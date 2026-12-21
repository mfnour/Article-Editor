import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Strict JSON body limit to handle reasonable base64 attachments safely
app.use(express.json({ limit: '25mb' }));

const ALLOWED_MODELS = new Set([
  'gemini-3.5-flash-lite',
  'gemini-helium',
  'gemini-4-hydrogen',
]);

const ALLOWED_THINKING_LEVELS = new Set(['minimal', 'low', 'medium', 'high']);

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const ALLOWED_DOC_MIMES = new Set(['application/pdf']);

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return geminiClient;
}

function approxTokens(text: string): number {
  if (!text) return 0;
  // Reasonable cross-script heuristic (Persian + English tokens)
  return Math.max(1, Math.ceil(text.length / 3.2));
}

function buildMarkdownTable(rows: unknown[][]): string {
  const cleaned = rows
    .filter((r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim() !== ''))
    .slice(0, 120);
  if (cleaned.length === 0) return '';
  const maxCols = Math.min(20, Math.max(...cleaned.map((r) => r.length)));
  const norm = (row: unknown[]) =>
    Array.from({ length: maxCols }, (_, i) =>
      String(row[i] ?? '')
        .replace(/\|/g, '\\|')
        .replace(/\r?\n/g, ' ')
        .trim(),
    );
  const header = norm(cleaned[0]);
  const sep = header.map(() => '---');
  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...cleaned.slice(1).map((r) => `| ${norm(r).join(' | ')} |`),
  ];
  return lines.join('\n');
}

function sanitizeFileName(name: string): string {
  return path.basename(String(name || 'file')).slice(0, 160);
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
});

// Parse Word (.docx), Excel (.xlsx/.xls/.csv), and plain text/markdown notes safely
app.post('/api/files/parse', async (req: Request, res: Response) => {
  try {
    const rawName = sanitizeFileName(req.body?.name);
    const mimeType = String(req.body?.mimeType || '').toLowerCase();
    const base64Data = String(req.body?.data || '');

    if (!base64Data) {
      res.status(400).json({ error: 'داده فایل ارسال نشده است.' });
      return;
    }

    const buffer = Buffer.from(base64Data, 'base64');
    if (buffer.byteLength > 15 * 1024 * 1024) {
      res.status(413).json({ error: 'حجم فایل بیشتر از ۱۵ مگابایت است.' });
      return;
    }

    const ext = path.extname(rawName).toLowerCase();

    if (
      ext === '.docx' ||
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      const result = await mammoth.extractRawText({ buffer });
      const text = result.value.trim().slice(0, 120000);
      res.json({
        name: rawName,
        kind: 'document',
        extractedText: text || 'متنی از این فایل Word استخراج نشد.',
      });
      return;
    }

    if (
      ext === '.xlsx' ||
      ext === '.xls' ||
      ext === '.csv' ||
      mimeType.includes('spreadsheet') ||
      mimeType === 'application/vnd.ms-excel' ||
      mimeType === 'text/csv'
    ) {
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const sheetSections: string[] = [];
      for (const sheetName of workbook.SheetNames.slice(0, 6)) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;
        const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
        const md = buildMarkdownTable(rows);
        if (md) {
          sheetSections.push(`### برگه: ${sheetName}\n\n${md}`);
        }
      }
      const extractedText = sheetSections.join('\n\n').slice(0, 120000);
      res.json({
        name: rawName,
        kind: 'spreadsheet',
        extractedText: extractedText || 'جدولی در فایل اکسل یافت نشد.',
      });
      return;
    }

    if (
      ext === '.txt' ||
      ext === '.md' ||
      ext === '.markdown' ||
      ext === '.json' ||
      ext === '.rtf' ||
      ext === '.tex' ||
      mimeType.startsWith('text/')
    ) {
      const text = buffer.toString('utf8').replace(/\0/g, '').trim().slice(0, 120000);
      res.json({
        name: rawName,
        kind: 'note',
        extractedText: text,
      });
      return;
    }

    res.status(415).json({ error: 'فرمت فایل برای استخراج متنی پشتیبانی نمی‌شود.' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'خطا در خواندن فایل.';
    res.status(500).json({ error: `خطا در پردازش فایل: ${message}` });
  }
});

interface IncomingAttachment {
  name: string;
  mimeType: string;
  kind: 'image' | 'pdf' | 'document' | 'spreadsheet' | 'note';
  data?: string;
  extractedText?: string;
}

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments?: IncomingAttachment[];
}

function buildContentBlocks(msg: IncomingMessage): Array<Record<string, unknown>> {
  const blocks: Array<Record<string, unknown>> = [];
  const textParts: string[] = [];

  if (Array.isArray(msg.attachments)) {
    for (const att of msg.attachments.slice(0, 8)) {
      const safeName = sanitizeFileName(att.name);
      const mime = String(att.mimeType || '').toLowerCase();

      if (att.kind === 'image' && att.data && ALLOWED_IMAGE_MIMES.has(mime)) {
        blocks.push({
          type: 'image',
          mime_type: mime,
          data: att.data,
        });
        textParts.push(`[تصویر پیوست‌شده: ${safeName}]`);
      } else if (att.kind === 'pdf' && att.data && ALLOWED_DOC_MIMES.has(mime)) {
        blocks.push({
          type: 'document',
          mime_type: 'application/pdf',
          data: att.data,
        });
        textParts.push(`[فایل PDF پیوست‌شده: ${safeName}]`);
      } else if (att.extractedText) {
        textParts.push(
          `--- پیوست: ${safeName} ---\n${String(att.extractedText).slice(0, 80000)}\n--- پایان پیوست ---`,
        );
      }
    }
  }

  const combinedText = [msg.content || '', ...textParts].filter(Boolean).join('\n\n').trim();
  if (combinedText) {
    blocks.push({
      type: 'text',
      text: combinedText,
    });
  }
  return blocks;
}

// SSE streaming article chat endpoint using Gemini Interactions API
app.post('/api/article/chat', async (req: Request, res: Response) => {
  const requestedModel = String(req.body?.model || 'gemini-helium');
  const model = ALLOWED_MODELS.has(requestedModel) ? requestedModel : 'gemini-helium';

  const rawThinking = String(req.body?.thinkingLevel || 'medium').toLowerCase();
  let thinkingLevel = ALLOWED_THINKING_LEVELS.has(rawThinking) ? rawThinking : 'medium';
  // Ensure compatibility per model spec
  if (model === 'gemini-4-hydrogen' && thinkingLevel === 'minimal') {
    thinkingLevel = 'low';
  }
  if (model === 'gemini-3.5-flash-lite') {
    thinkingLevel = 'minimal';
  }

  const systemInstruction = String(req.body?.systemInstruction || '').slice(0, 32000);
  const messages: IncomingMessage[] = Array.isArray(req.body?.messages)
    ? req.body.messages.slice(-24)
    : [];

  if (messages.length === 0) {
    res.status(400).json({ error: 'پیامی برای ارسال وجود ندارد.' });
    return;
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch {
    res.status(503).json({
      error:
        'کلید دسترسی سرویس هوش مصنوعی تنظیم نشده است. لطفاً آن را در بخش Settings > Secrets بررسی کنید.',
    });
    return;
  }

  // Convert conversation history to stateless Interactions API turns
  const inputSteps: Array<Record<string, unknown>> = [];
  let inputCharCount = systemInstruction.length;

  for (const msg of messages) {
    if (msg.role === 'user') {
      const content = buildContentBlocks(msg);
      if (content.length > 0) {
        inputSteps.push({ type: 'user_input', content });
        for (const blk of content) {
          if (blk.type === 'text' && typeof blk.text === 'string') {
            inputCharCount += blk.text.length;
          } else if (blk.type === 'image') {
            inputCharCount += 1200;
          } else if (blk.type === 'document') {
            inputCharCount += 4500;
          }
        }
      }
    } else if (msg.role === 'assistant' && msg.content.trim()) {
      inputSteps.push({
        type: 'model_output',
        content: [{ type: 'text', text: msg.content }],
      });
      inputCharCount += msg.content.length;
    }
  }

  if (inputSteps.length === 0) {
    res.status(400).json({ error: 'محتوای معتبری برای پردازش یافت نشد.' });
    return;
  }

  // Set up SSE headers
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  let outputText = '';
  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  try {
    const stream = await ai.interactions.create({
      model,
      input: inputSteps as never,
      system_instruction: systemInstruction || undefined,
      generation_config: {
        thinking_level: thinkingLevel as 'minimal' | 'low' | 'medium' | 'high',
      },
      stream: true,
      store: false,
    });

    for await (const event of stream) {
      if (closed) break;
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        outputText += event.delta.text;
        sendEvent({ type: 'delta', text: event.delta.text });
      }
    }

    if (!closed) {
      sendEvent({
        type: 'done',
        usage: {
          inputTokens: approxTokens('x'.repeat(inputCharCount)),
          outputTokens: approxTokens(outputText),
        },
      });
      res.end();
    }
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'خطای نامشخص در ارتباط با مدل.';
    let userMsg = rawMsg;
    if (/429|RESOURCE_EXHAUSTED/i.test(rawMsg)) {
      userMsg = 'سهمیه مصرفی مدل موقتاً تکمیل شده است (429). لطفاً مدل سبک‌تر را امتحان کنید یا سهمیه کلید را بررسی نمایید.';
    } else if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(rawMsg)) {
      userMsg = 'دسترسی کلید API رد شد. لطفاً وضعیت کلید را در بخش Settings > Secrets بررسی کنید.';
    } else if (/404|NOT_FOUND/i.test(rawMsg)) {
      userMsg = `مدل انتخاب‌شده (${model}) در دسترس نیست. لطفاً مدل دیگری را انتخاب کنید.`;
    }
    if (!closed) {
      sendEvent({ type: 'error', error: userMsg });
      res.end();
    }
  }
});

// Mount Vite in dev or serve static dist in production
async function startServer() {
  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Chat Article server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
