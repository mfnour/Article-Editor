// server.ts
import "dotenv/config";
import express from "express";
import path from "path";
import fs from "fs";
import { GoogleGenAI } from "@google/genai";
import mammoth from "mammoth";
import * as XLSX from "xlsx";
var app = express();
var PORT = Number(process.env.PORT || 3e3);
var isProd = process.env.NODE_ENV === "production";
app.use(express.json({ limit: "25mb" }));
var ALLOWED_MODELS = /* @__PURE__ */ new Set([
  "gemini-3.5-flash-lite",
  "gemini-helium",
  "gemini-4-hydrogen"
]);
var ALLOWED_THINKING_LEVELS = /* @__PURE__ */ new Set(["minimal", "low", "medium", "high"]);
var ALLOWED_IMAGE_MIMES = /* @__PURE__ */ new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif"
]);
var ALLOWED_DOC_MIMES = /* @__PURE__ */ new Set(["application/pdf"]);
var geminiClient = null;
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY_MISSING");
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } }
    });
  }
  return geminiClient;
}
function approxTokens(text) {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 3.2));
}
function buildMarkdownTable(rows) {
  const cleaned = rows.filter((r) => Array.isArray(r) && r.some((cell) => String(cell ?? "").trim() !== "")).slice(0, 120);
  if (cleaned.length === 0) return "";
  const maxCols = Math.min(20, Math.max(...cleaned.map((r) => r.length)));
  const norm = (row) => Array.from(
    { length: maxCols },
    (_, i) => String(row[i] ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim()
  );
  const header = norm(cleaned[0]);
  const sep = header.map(() => "---");
  const lines = [
    `| ${header.join(" | ")} |`,
    `| ${sep.join(" | ")} |`,
    ...cleaned.slice(1).map((r) => `| ${norm(r).join(" | ")} |`)
  ];
  return lines.join("\n");
}
function sanitizeFileName(name) {
  return path.basename(String(name || "file")).slice(0, 160);
}
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
});
app.post("/api/files/parse", async (req, res) => {
  try {
    const rawName = sanitizeFileName(req.body?.name);
    const mimeType = String(req.body?.mimeType || "").toLowerCase();
    const base64Data = String(req.body?.data || "");
    if (!base64Data) {
      res.status(400).json({ error: "\u062F\u0627\u062F\u0647 \u0641\u0627\u06CC\u0644 \u0627\u0631\u0633\u0627\u0644 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A." });
      return;
    }
    const buffer = Buffer.from(base64Data, "base64");
    if (buffer.byteLength > 15 * 1024 * 1024) {
      res.status(413).json({ error: "\u062D\u062C\u0645 \u0641\u0627\u06CC\u0644 \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u06F1\u06F5 \u0645\u06AF\u0627\u0628\u0627\u06CC\u062A \u0627\u0633\u062A." });
      return;
    }
    const ext = path.extname(rawName).toLowerCase();
    if (ext === ".docx" || mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
      const result = await mammoth.extractRawText({ buffer });
      const text = result.value.trim().slice(0, 12e4);
      res.json({
        name: rawName,
        kind: "document",
        extractedText: text || "\u0645\u062A\u0646\u06CC \u0627\u0632 \u0627\u06CC\u0646 \u0641\u0627\u06CC\u0644 Word \u0627\u0633\u062A\u062E\u0631\u0627\u062C \u0646\u0634\u062F."
      });
      return;
    }
    if (ext === ".xlsx" || ext === ".xls" || ext === ".csv" || mimeType.includes("spreadsheet") || mimeType === "application/vnd.ms-excel" || mimeType === "text/csv") {
      const workbook = XLSX.read(buffer, { type: "buffer" });
      const sheetSections = [];
      for (const sheetName of workbook.SheetNames.slice(0, 6)) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
        const md = buildMarkdownTable(rows);
        if (md) {
          sheetSections.push(`### \u0628\u0631\u06AF\u0647: ${sheetName}

${md}`);
        }
      }
      const extractedText = sheetSections.join("\n\n").slice(0, 12e4);
      res.json({
        name: rawName,
        kind: "spreadsheet",
        extractedText: extractedText || "\u062C\u062F\u0648\u0644\u06CC \u062F\u0631 \u0641\u0627\u06CC\u0644 \u0627\u06A9\u0633\u0644 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F."
      });
      return;
    }
    if (ext === ".txt" || ext === ".md" || ext === ".markdown" || ext === ".json" || ext === ".rtf" || ext === ".tex" || mimeType.startsWith("text/")) {
      const text = buffer.toString("utf8").replace(/\0/g, "").trim().slice(0, 12e4);
      res.json({
        name: rawName,
        kind: "note",
        extractedText: text
      });
      return;
    }
    res.status(415).json({ error: "\u0641\u0631\u0645\u062A \u0641\u0627\u06CC\u0644 \u0628\u0631\u0627\u06CC \u0627\u0633\u062A\u062E\u0631\u0627\u062C \u0645\u062A\u0646\u06CC \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0646\u0645\u06CC\u200C\u0634\u0648\u062F." });
  } catch (err) {
    const message = err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u062E\u0648\u0627\u0646\u062F\u0646 \u0641\u0627\u06CC\u0644.";
    res.status(500).json({ error: `\u062E\u0637\u0627 \u062F\u0631 \u067E\u0631\u062F\u0627\u0632\u0634 \u0641\u0627\u06CC\u0644: ${message}` });
  }
});
function buildContentBlocks(msg) {
  const blocks = [];
  const textParts = [];
  if (Array.isArray(msg.attachments)) {
    for (const att of msg.attachments.slice(0, 8)) {
      const safeName = sanitizeFileName(att.name);
      const mime = String(att.mimeType || "").toLowerCase();
      if (att.kind === "image" && att.data && ALLOWED_IMAGE_MIMES.has(mime)) {
        blocks.push({
          type: "image",
          mime_type: mime,
          data: att.data
        });
        textParts.push(`[\u062A\u0635\u0648\u06CC\u0631 \u067E\u06CC\u0648\u0633\u062A\u200C\u0634\u062F\u0647: ${safeName}]`);
      } else if (att.kind === "pdf" && att.data && ALLOWED_DOC_MIMES.has(mime)) {
        blocks.push({
          type: "document",
          mime_type: "application/pdf",
          data: att.data
        });
        textParts.push(`[\u0641\u0627\u06CC\u0644 PDF \u067E\u06CC\u0648\u0633\u062A\u200C\u0634\u062F\u0647: ${safeName}]`);
      } else if (att.extractedText) {
        textParts.push(
          `--- \u067E\u06CC\u0648\u0633\u062A: ${safeName} ---
${String(att.extractedText).slice(0, 8e4)}
--- \u067E\u0627\u06CC\u0627\u0646 \u067E\u06CC\u0648\u0633\u062A ---`
        );
      }
    }
  }
  const combinedText = [msg.content || "", ...textParts].filter(Boolean).join("\n\n").trim();
  if (combinedText) {
    blocks.push({
      type: "text",
      text: combinedText
    });
  }
  return blocks;
}
app.post("/api/article/chat", async (req, res) => {
  const requestedModel = String(req.body?.model || "gemini-helium");
  const model = ALLOWED_MODELS.has(requestedModel) ? requestedModel : "gemini-helium";
  const rawThinking = String(req.body?.thinkingLevel || "medium").toLowerCase();
  let thinkingLevel = ALLOWED_THINKING_LEVELS.has(rawThinking) ? rawThinking : "medium";
  if (model === "gemini-4-hydrogen" && thinkingLevel === "minimal") {
    thinkingLevel = "low";
  }
  if (model === "gemini-3.5-flash-lite") {
    thinkingLevel = "minimal";
  }
  const systemInstruction = String(req.body?.systemInstruction || "").slice(0, 32e3);
  const messages = Array.isArray(req.body?.messages) ? req.body.messages.slice(-24) : [];
  if (messages.length === 0) {
    res.status(400).json({ error: "\u067E\u06CC\u0627\u0645\u06CC \u0628\u0631\u0627\u06CC \u0627\u0631\u0633\u0627\u0644 \u0648\u062C\u0648\u062F \u0646\u062F\u0627\u0631\u062F." });
    return;
  }
  let ai;
  try {
    ai = getGeminiClient();
  } catch {
    res.status(503).json({
      error: "\u06A9\u0644\u06CC\u062F \u062F\u0633\u062A\u0631\u0633\u06CC \u0633\u0631\u0648\u06CC\u0633 \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06CC \u062A\u0646\u0638\u06CC\u0645 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u0622\u0646 \u0631\u0627 \u062F\u0631 \u0628\u062E\u0634 Settings > Secrets \u0628\u0631\u0631\u0633\u06CC \u06A9\u0646\u06CC\u062F."
    });
    return;
  }
  const inputSteps = [];
  let inputCharCount = systemInstruction.length;
  for (const msg of messages) {
    if (msg.role === "user") {
      const content = buildContentBlocks(msg);
      if (content.length > 0) {
        inputSteps.push({ type: "user_input", content });
        for (const blk of content) {
          if (blk.type === "text" && typeof blk.text === "string") {
            inputCharCount += blk.text.length;
          } else if (blk.type === "image") {
            inputCharCount += 1200;
          } else if (blk.type === "document") {
            inputCharCount += 4500;
          }
        }
      }
    } else if (msg.role === "assistant" && msg.content.trim()) {
      inputSteps.push({
        type: "model_output",
        content: [{ type: "text", text: msg.content }]
      });
      inputCharCount += msg.content.length;
    }
  }
  if (inputSteps.length === 0) {
    res.status(400).json({ error: "\u0645\u062D\u062A\u0648\u0627\u06CC \u0645\u0639\u062A\u0628\u0631\u06CC \u0628\u0631\u0627\u06CC \u067E\u0631\u062F\u0627\u0632\u0634 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    return;
  }
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
  const sendEvent = (payload) => {
    res.write(`data: ${JSON.stringify(payload)}

`);
  };
  let outputText = "";
  let closed = false;
  req.on("close", () => {
    closed = true;
  });
  try {
    const stream = await ai.interactions.create({
      model,
      input: inputSteps,
      system_instruction: systemInstruction || void 0,
      generation_config: {
        thinking_level: thinkingLevel
      },
      stream: true,
      store: false
    });
    for await (const event of stream) {
      if (closed) break;
      if (event.event_type === "step.delta" && event.delta.type === "text" && event.delta.text) {
        outputText += event.delta.text;
        sendEvent({ type: "delta", text: event.delta.text });
      }
    }
    if (!closed) {
      sendEvent({
        type: "done",
        usage: {
          inputTokens: approxTokens("x".repeat(inputCharCount)),
          outputTokens: approxTokens(outputText)
        }
      });
      res.end();
    }
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : "\u062E\u0637\u0627\u06CC \u0646\u0627\u0645\u0634\u062E\u0635 \u062F\u0631 \u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 \u0645\u062F\u0644.";
    let userMsg = rawMsg;
    if (/429|RESOURCE_EXHAUSTED/i.test(rawMsg)) {
      userMsg = "\u0633\u0647\u0645\u06CC\u0647 \u0645\u0635\u0631\u0641\u06CC \u0645\u062F\u0644 \u0645\u0648\u0642\u062A\u0627\u064B \u062A\u06A9\u0645\u06CC\u0644 \u0634\u062F\u0647 \u0627\u0633\u062A (429). \u0644\u0637\u0641\u0627\u064B \u0645\u062F\u0644 \u0633\u0628\u06A9\u200C\u062A\u0631 \u0631\u0627 \u0627\u0645\u062A\u062D\u0627\u0646 \u06A9\u0646\u06CC\u062F \u06CC\u0627 \u0633\u0647\u0645\u06CC\u0647 \u06A9\u0644\u06CC\u062F \u0631\u0627 \u0628\u0631\u0631\u0633\u06CC \u0646\u0645\u0627\u06CC\u06CC\u062F.";
    } else if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(rawMsg)) {
      userMsg = "\u062F\u0633\u062A\u0631\u0633\u06CC \u06A9\u0644\u06CC\u062F API \u0631\u062F \u0634\u062F. \u0644\u0637\u0641\u0627\u064B \u0648\u0636\u0639\u06CC\u062A \u06A9\u0644\u06CC\u062F \u0631\u0627 \u062F\u0631 \u0628\u062E\u0634 Settings > Secrets \u0628\u0631\u0631\u0633\u06CC \u06A9\u0646\u06CC\u062F.";
    } else if (/404|NOT_FOUND/i.test(rawMsg)) {
      userMsg = `\u0645\u062F\u0644 \u0627\u0646\u062A\u062E\u0627\u0628\u200C\u0634\u062F\u0647 (${model}) \u062F\u0631 \u062F\u0633\u062A\u0631\u0633 \u0646\u06CC\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u0645\u062F\u0644 \u062F\u06CC\u06AF\u0631\u06CC \u0631\u0627 \u0627\u0646\u062A\u062E\u0627\u0628 \u06A9\u0646\u06CC\u062F.`;
    }
    if (!closed) {
      sendEvent({ type: "error", error: userMsg });
      res.end();
    }
  }
});
async function startServer() {
  if (!isProd) {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      const indexHtml = path.join(distPath, "index.html");
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Build output not found.");
      }
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Chat Article server running on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
