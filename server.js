// server.ts
import dotenv from "dotenv";
import express from "express";
import path from "path";
import fs from "fs";
import mammoth from "mammoth";
import * as XLSX from "xlsx";
dotenv.config({ path: ".env.local" });
dotenv.config();
var app = express();
var PORT = Number(process.env.PORT || 3e3);
var isProd = process.env.NODE_ENV === "production";
app.use(express.json({ limit: "25mb" }));
var MODEL_LIMITS = {
  "gapgpt/deepseek-v4.1-flash": { output: 1200, input: 12e3 },
  "deepseek-v4-pro": { output: 2200, input: 16e3 },
  "gpt-5.6-luna": { output: 1200, input: 12e3 },
  "gpt-5.6-terra": { output: 2e3, input: 16e3 },
  "gpt-5.6-sol": { output: 2600, input: 2e4 },
  "claude-haiku-5-5": { output: 1200, input: 12e3 },
  "claude-sonnet-5-5": { output: 2200, input: 16e3 },
  "gemini-2.5-pro": { output: 2200, input: 16e3 }
};
var requestTimes = /* @__PURE__ */ new Map();
var dailyUsage = /* @__PURE__ */ new Map();
var ALLOWED_IMAGE_MIMES = /* @__PURE__ */ new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
var ALLOWED_DOC_MIMES = /* @__PURE__ */ new Set(["application/pdf"]);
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
  res.json({ ok: true, hasKey: Boolean(process.env.GAPGPT_API_KEY) });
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
  const key = process.env.GAPGPT_API_KEY;
  if (!key) {
    res.status(503).json({ error: "\u06A9\u0644\u06CC\u062F GapGPT \u062A\u0646\u0638\u06CC\u0645 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A." });
    return;
  }
  const ip = req.ip || "unknown";
  const now = Date.now();
  const recent = (requestTimes.get(ip) || []).filter((t) => now - t < 6e4);
  if (recent.length >= 12) {
    res.status(429).json({ error: "\u062A\u0639\u062F\u0627\u062F \u062F\u0631\u062E\u0648\u0627\u0633\u062A\u200C\u0647\u0627 \u0632\u06CC\u0627\u062F \u0627\u0633\u062A. \u06CC\u06A9 \u062F\u0642\u06CC\u0642\u0647 \u062F\u06CC\u06AF\u0631 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F." });
    return;
  }
  const raw = Array.isArray(req.body?.messages) ? req.body.messages : [];
  if (!raw.length || raw.length > 24) {
    res.status(400).json({ error: "\u062A\u0639\u062F\u0627\u062F \u067E\u06CC\u0627\u0645\u200C\u0647\u0627 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    return;
  }
  const last = raw[raw.length - 1];
  const unsupported = raw.some((m) => (m.attachments || []).some((a) => a.kind === "pdf" || a.kind === "image" && req.body?.autoModel !== true && !["claude-haiku-5-5", "claude-sonnet-5-5", "gemini-2.5-pro"].includes(String(req.body?.model))));
  if (unsupported) {
    res.status(415).json({ error: "\u0628\u0631\u0627\u06CC \u062A\u0635\u0648\u06CC\u0631 \u0645\u062F\u0644 Claude \u06CC\u0627 Gemini \u0631\u0627 \u0627\u0646\u062A\u062E\u0627\u0628 \u06A9\u0646\u06CC\u062F. PDF \u0631\u0627 \u0628\u0647 \u0645\u062A\u0646 \u062A\u0628\u062F\u06CC\u0644 \u0648 \u0627\u0631\u0633\u0627\u0644 \u06A9\u0646\u06CC\u062F." });
    return;
  }
  if (last?.role !== "user" || !String(last.content || "").trim() && !last.attachments?.length) {
    res.status(400).json({ error: "\u067E\u06CC\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631 \u062E\u0627\u0644\u06CC \u0627\u0633\u062A." });
    return;
  }
  let model = String(req.body?.model || "gapgpt/deepseek-v4.1-flash");
  if (req.body?.autoModel === true) {
    const latest = String(last.content || "");
    model = (last.attachments || []).some((a) => a.kind === "image") ? "claude-haiku-5-5" : latest.length > 5e3 || /تحلیل عمیق|استدلال پیچیده|مقاله کامل/.test(latest) ? "gpt-5.6-terra" : "gapgpt/deepseek-v4.1-flash";
  }
  const limits = MODEL_LIMITS[model];
  if (!limits) {
    res.status(400).json({ error: "\u0645\u062F\u0644 \u0627\u0646\u062A\u062E\u0627\u0628\u200C\u0634\u062F\u0647 \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
    return;
  }
  const messages = [];
  const system = String(req.body?.systemInstruction || "").slice(0, 12e3);
  if (system) messages.push({ role: "system", content: system });
  let inputChars = system.length;
  for (const msg of raw) {
    if (msg.role !== "user" && msg.role !== "assistant") {
      res.status(400).json({ error: "\u0646\u0642\u0634 \u067E\u06CC\u0627\u0645 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
      return;
    }
    const blocks = buildContentBlocks(msg);
    const content = blocks.map((block) => block.type === "text" ? String(block.text || "") : block.type === "image" ? { type: "image_url", image_url: { url: `data:${block.mime_type};base64,${block.data}` } } : { type: "text", text: "[\u0641\u0627\u06CC\u0644 PDF \u062F\u0631 \u0627\u06CC\u0646 \u0645\u0633\u06CC\u0631 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0646\u0645\u06CC\u200C\u0634\u0648\u062F\u061B \u0645\u062A\u0646 \u0622\u0646 \u0631\u0627 \u0627\u0631\u0633\u0627\u0644 \u06A9\u0646\u06CC\u062F.]" });
    inputChars += content.reduce((n, c) => n + (typeof c === "string" ? c.length : 1200), 0);
    messages.push({ role: msg.role, content: content.every((c) => typeof c === "string") ? content.join("\n\n") : content.map((c) => typeof c === "string" ? { type: "text", text: c } : c) });
  }
  const day = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const quota = dailyUsage.get(ip);
  const quotaState = quota?.day === day ? quota : { day, tokens: 0, requests: 0 };
  if (quotaState.requests >= 100 || quotaState.tokens + Math.ceil(inputChars / 3.2) + limits.output > 6e4) {
    res.status(429).json({ error: "\u0633\u0642\u0641 \u0645\u0635\u0631\u0641 \u0631\u0648\u0632\u0627\u0646\u0647 \u0633\u0631\u0648\u0631 \u062A\u06A9\u0645\u06CC\u0644 \u0634\u062F\u0647 \u0627\u0633\u062A." });
    return;
  }
  if (inputChars > limits.input * 3.2) {
    res.status(413).json({ error: "\u0645\u062A\u0646 \u06AF\u0641\u062A\u06AF\u0648 \u0627\u0632 \u0633\u0642\u0641 \u0627\u06CC\u0646 \u0645\u062F\u0644 \u0628\u06CC\u0634\u062A\u0631 \u0627\u0633\u062A. \u06AF\u0641\u062A\u06AF\u0648 \u0631\u0627 \u06A9\u0648\u062A\u0627\u0647\u200C\u062A\u0631 \u06A9\u0646\u06CC\u062F." });
    return;
  }
  recent.push(now);
  requestTimes.set(ip, recent);
  quotaState.requests++;
  quotaState.tokens += Math.ceil(inputChars / 3.2) + limits.output;
  dailyUsage.set(ip, quotaState);
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  let upstream;
  try {
    upstream = await fetch("https://api.gapgpt.ir/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, stream: true, stream_options: { include_usage: true }, max_tokens: limits.output })
    });
  } catch (error) {
    res.status(502).json({ error: "\u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 \u0633\u0631\u0648\u06CC\u0633 \u0645\u062F\u0644 \u0628\u0631\u0642\u0631\u0627\u0631 \u0646\u0634\u062F." });
    return;
  }
  if (!upstream.ok || !upstream.body) {
    const body = await upstream.text().catch(() => "");
    res.status(upstream.status === 429 ? 429 : 502).json({ error: `\u0633\u0631\u0648\u06CC\u0633 \u0645\u062F\u0644 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0631\u0627 \u0646\u067E\u0630\u06CC\u0631\u0641\u062A (${upstream.status}). ${body.slice(0, 250)}` });
    return;
  }
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("X-Accel-Buffering", "no");
  const send = (payload) => res.write(`data: ${JSON.stringify(payload)}

`);
  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "", output = "", usage = {};
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop() || "";
      for (const event of events) for (const line of event.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") continue;
        try {
          const parsed = JSON.parse(data);
          const delta = parsed.choices?.[0]?.delta?.content;
          if (typeof delta === "string") {
            output += delta;
            send({ type: "delta", text: delta });
          }
          if (parsed.usage) usage = { inputTokens: parsed.usage.prompt_tokens, outputTokens: parsed.usage.completion_tokens };
        } catch {
        }
      }
    }
    send({ type: "done", model, usage: { inputTokens: usage.inputTokens || approxTokens("x".repeat(inputChars)), outputTokens: usage.outputTokens || approxTokens(output) } });
  } catch {
    if (!controller.signal.aborted) send({ type: "error", error: "\u062C\u0631\u06CC\u0627\u0646 \u067E\u0627\u0633\u062E \u0645\u062F\u0644 \u0642\u0637\u0639 \u0634\u062F." });
  } finally {
    res.end();
    reader.releaseLock();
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
