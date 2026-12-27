import { accountLimits, effectiveLimits } from './backend/usage-policy';
import { openAppDatabase } from './backend/database';
import { workspaceStore, validWorkspace, MAX_WORKSPACE_BYTES } from './backend/workspace';
import { configureAuth, currentUser, login, logout, requireUser, register, captcha } from './backend/auth';
import { openQuotaLedger } from './backend/quota';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { AI_MODELS, DEFAULT_MODEL_ID } from './src/data/defaults';
import { selectModelForPrompt } from './src/utils/modelRouter';
import { publicPaths } from './src/public/content';

const appDatabase = openAppDatabase(process.env.APP_DB_PATH || '.runtime/app.sqlite');
configureAuth(appDatabase);
const workspaces = workspaceStore(appDatabase);
const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Strict JSON body limit to handle reasonable base64 attachments safely
app.disable('x-powered-by');
app.use((req, res, next) => {
  if (['POST','PUT','DELETE'].includes(req.method) && req.headers['sec-fetch-site'] === 'cross-site') {
    res.status(403).json({ error: 'درخواست از سایت دیگر مجاز نیست.' }); return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});
app.use(express.json({ limit: '26mb' }));

app.get('/api/auth/captcha', captcha);
app.post('/api/auth/register', register);
app.post('/api/auth/login', login);
app.post('/api/auth/logout', logout);
app.get('/api/auth/me', (req, res) => { const username = currentUser(req); if (!username) { res.status(401).json({ error: 'وارد نشده‌اید.' }); return; } res.json({ username }); });
app.use('/api', requireUser);

app.get('/api/workspace', (req, res) => res.json(workspaces.get(currentUser(req)!)));
app.put('/api/workspace', (req, res) => {
  const { state, version } = req.body ?? {};
  if (!Number.isSafeInteger(version) || version < 0 || !validWorkspace(state)) {
    res.status(400).json({error:'ساختار فضای کار معتبر نیست.'}); return;
  }
  if (Buffer.byteLength(JSON.stringify(state), 'utf8') > MAX_WORKSPACE_BYTES) {
    res.status(413).json({error:'فضای کار از سقف ۲۵ مگابایت بیشتر است.'}); return;
  }
  const saved = workspaces.put(currentUser(req)!, version, state);
  if (!saved) { res.status(409).json({error:'نسخه جدیدتری از فضای کار روی سرور ذخیره شده است.'}); return; }
  res.json({version:saved.version,updatedAt:saved.updatedAt});
});

const MODEL_LIMITS = new Map(AI_MODELS.map(m => [m.id, m] as const));
const requestTimes = new Map<string, number[]>();
const ledger = openQuotaLedger(process.env.QUOTA_DB_PATH || '.runtime/usage.sqlite');
setInterval(() => {
  const cutoff = Date.now() - 60000;
  for (const [ip,times] of requestTimes) if (times.at(-1)! < cutoff) requestTimes.delete(ip);
}, 60000).unref();
app.get('/api/usage', (req, res) => {
  const username = currentUser(req)!;
  const day = new Date().toISOString().slice(0, 10);
  const adminLimits = accountLimits(username);
  const limits = effectiveLimits(adminLimits, workspaces.get(username).state?.usageSettings);
  const report = ledger.report(day, 'user:' + username);
  res.setHeader('Cache-Control', 'no-store');
  res.json({day, resetAt: new Date(Date.parse(day) + 86400000).toISOString(),
    adminLimits, limits, ...report,
    remainingTokens: Math.max(0, limits.dailyTokenLimit - report.tokens),
    remainingRequests: Math.max(0, limits.dailyMessageLimit - report.requests)});
});

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const ALLOWED_DOC_MIMES = new Set(['application/pdf']);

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
  res.json({ ok: true, hasKey: Boolean(process.env.GAPGPT_API_KEY) });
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
    if (ext === '.pdf' || mimeType === 'application/pdf') {
      const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const task = getDocument({ data: new Uint8Array(buffer), useSystemFonts: false });
      try {
        const document = await task.promise;
        const pages: string[] = [];
        for (let n = 1; n <= Math.min(document.numPages, 100); n++) {
          const page = await document.getPage(n);
          const content = await page.getTextContent();
          pages.push(content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join(''));
          page.cleanup();
        }
        const text = pages.join('\n\n').trim();
        if (!text) { res.status(422).json({error:'PDF متن قابل استخراج ندارد. برای فایل اسکن‌شده ابتدا OCR انجام دهید.'}); return; }
        if (document.numPages > 100 || text.length > 120000) {
          res.status(413).json({error:'PDF بیش از ۱۰۰ صفحه یا ۱۲۰ هزار نویسه دارد. بخش مورد نیاز را جدا کنید.'}); return;
        }
        res.json({name:rawName,kind:'document',extractedText:text}); return;
      } finally { await task.destroy(); }
    }

    if (
      ext === '.docx' ||
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      const result = await mammoth.extractRawText({ buffer });
      const text = result.value.trim().slice(0, 120000);
      if (!text) { res.status(422).json({ error: 'فایل Word متن قابل خواندن ندارد.' }); return; }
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
      const workbook = XLSX.read(buffer, { type: 'buffer', sheetRows: 120 });
      const sheetSections: string[] = [];
      for (const sheetName of workbook.SheetNames.slice(0, 6)) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;
        if (!sheet['!ref']) continue;
        const range = XLSX.utils.decode_range(sheet['!ref']);
        range.e.c = Math.min(range.e.c, range.s.c + 19);
        range.e.r = Math.min(range.e.r, range.s.r + 119);
        const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { range, header: 1, defval: '' });
        const md = buildMarkdownTable(rows);
        if (md) {
          sheetSections.push(`### برگه: ${sheetName}\n\n${md}`);
        }
      }
      const extractedText = sheetSections.join('\n\n').slice(0, 120000);
      if (!extractedText) { res.status(422).json({ error: 'فایل جدول قابل خواندن ندارد.' }); return; }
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
    res.status(422).json({ error: 'فایل قابل پردازش نیست یا ساختار آن آسیب دیده است.' });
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

// GapGPT OpenAI-compatible chat endpoint. All model and budget decisions are enforced here.
app.post('/api/article/chat', async (req: Request, res: Response) => {
  const key = process.env.GAPGPT_API_KEY;
  if (!key) { res.status(503).json({ error: 'کلید GapGPT تنظیم نشده است.' }); return; }
  const username = currentUser(req)!;
  const client = 'user:' + username;
  const now = Date.now();
  const recent = (requestTimes.get(client) || []).filter(t => now - t < 60_000);
  if (recent.length >= 12) { res.status(429).json({ error: 'تعداد درخواست‌ها زیاد است. یک دقیقه دیگر تلاش کنید.' }); return; }
  const raw = Array.isArray(req.body?.messages) ? req.body.messages.slice(-12) : [];
  if (!raw.length) { res.status(400).json({ error: 'پیامی برای ارسال وجود ندارد.' }); return; }
  if (!raw.every((msg: IncomingMessage) =>
    msg && ['user','assistant'].includes(msg.role) && typeof msg.content === 'string' &&
    (msg.attachments === undefined || (Array.isArray(msg.attachments) && msg.attachments.length <= 8 &&
      msg.attachments.every(a => a && typeof a.name === 'string' && typeof a.mimeType === 'string' &&
        (a.data === undefined || typeof a.data === 'string') &&
        (a.extractedText === undefined || typeof a.extractedText === 'string')))))) {
    res.status(400).json({ error: 'ساختار پیام یا پیوست معتبر نیست.' }); return;
  }
  const last = raw[raw.length - 1];
  if (raw.some((m: IncomingMessage) => (m.attachments || []).some(a => a.kind === 'pdf'))) { res.status(415).json({ error: 'PDF را به متن تبدیل و ارسال کنید.' }); return; }
  if (raw.some((m: IncomingMessage) => (m.attachments || []).some(a =>
    a.kind === 'image' ? !a.data || !ALLOWED_IMAGE_MIMES.has(String(a.mimeType).toLowerCase()) :
    !['document','spreadsheet','note'].includes(a.kind) || !a.extractedText?.trim()))) {
    res.status(415).json({ error: 'پیوست پشتیبانی‌نشده یا بدون متن است؛ درخواست ارسال نشد.' }); return;
  }
  if (last?.role !== 'user' || (!String(last.content || '').trim() && !last.attachments?.length)) {
    res.status(400).json({ error: 'پیام کاربر خالی است.' }); return;
  }
  const selected = req.body?.autoModel === true
    ? selectModelForPrompt(String(last.content || ''), raw.flatMap((m: IncomingMessage) => m.attachments ?? []))
    : { modelId: String(req.body?.model || DEFAULT_MODEL_ID) };
  const model = selected.modelId;
  const limits = MODEL_LIMITS.get(model);
  if (!limits) { res.status(400).json({ error: 'مدل انتخاب‌شده مجاز نیست.' }); return; }
  if (raw.some((m: IncomingMessage) => (m.attachments || []).some(a => a.kind === 'image')) && !limits.vision) {
    res.status(415).json({ error: 'مدل انتخابی ورودی تصویر ندارد. Claude یا Gemini Argon را انتخاب کنید.' }); return;
  }
  const messages: Array<Record<string, unknown>> = [];
  const system = String(req.body?.systemInstruction || '').slice(0, 12000);
  if (system) messages.push({ role: 'system', content: system });
  let inputChars = system.length;
  for (const msg of raw) {
    if (msg.role !== 'user' && msg.role !== 'assistant') { res.status(400).json({ error: 'نقش پیام معتبر نیست.' }); return; }
    const blocks = buildContentBlocks(msg);
    const content = blocks.map(block => block.type === 'text' ? String(block.text || '') :
      block.type === 'image' ? { type: 'image_url', image_url: { url: `data:${block.mime_type};base64,${block.data}` } } :
      { type: 'text', text: '[فایل PDF در این مسیر پشتیبانی نمی‌شود؛ متن آن را ارسال کنید.]' });
    inputChars += content.reduce<number>((n, c) => n + (typeof c === 'string' ? c.length : 1200), 0);
    messages.push({ role: msg.role, content: content.every(c => typeof c === 'string') ? content.join('\n\n') : content.map(c => typeof c === 'string' ? { type: 'text', text: c } : c) });
  }
  const shortAnswer = /(?:فقط (?:یک کلمه|یک جمله)|پاسخ کوتاه|مختصر|brief answer|one sentence)/i.test(String(last.content || ''));
  const desiredOutput = shortAnswer ? Math.min(limits.outputLimit, 600) : limits.outputLimit;
  const day = new Date().toISOString().slice(0, 10);
  let policy;
  try {
    policy = effectiveLimits(accountLimits(username), workspaces.get(username).state?.usageSettings, req.body?.usageSettings);
  } catch {
    res.status(503).json({error:'تنظیمات سهمیه حساب معتبر نیست. با مدیر تماس بگیرید.'}); return;
  }
  const estimatedInput = Math.ceil(inputChars / 3.2);
  if (estimatedInput > limits.inputLimit) { res.status(413).json({ error: 'متن گفتگو از سقف این مدل بیشتر است.' }); return; }
  const reservation = ledger.reserve(day, client, estimatedInput, desiredOutput, policy.dailyTokenLimit, policy.dailyMessageLimit, Math.max(1000, Number(process.env.GLOBAL_DAILY_TOKEN_LIMIT) || 60000), model);
  if (!reservation) {
    res.status(429).json({error:'بودجه حساب یا سقف مشترک سرویس برای این درخواست کافی نیست.',code:'QUOTA_EXCEEDED'}); return;
  }
  const outputBudget = reservation.output;
  recent.push(now); requestTimes.set(client, recent);
  const controller = new AbortController();
  res.on('close', () => controller.abort());
  let upstream: globalThis.Response;
  try {
    upstream = await fetch('https://api.gapgpt.ir/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(180000)]),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, stream: true, stream_options: { include_usage: true }, max_tokens: outputBudget }),
    });
  } catch (error) {
    reservation.uncertain();
    res.status(502).json({ error: 'ارتباط با سرویس مدل برقرار نشد.' }); return;
  }
  if (!upstream.ok || !upstream.body) {
    reservation.settle(0, false);
    await upstream.body?.cancel();
    res.status(upstream.status === 429 ? 429 : 502).json({ error: `سرویس مدل درخواست را نپذیرفت (${upstream.status}).` }); return;
  }
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  const send = (payload: unknown) => res.write(`data: ${JSON.stringify(payload)}\n\n`);
  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '', output = '', usage: { inputTokens?: number; outputTokens?: number } = {};
  let finished = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n');
      const events = buffer.split('\n\n'); buffer = events.pop() || '';
      for (const event of events) for (const line of event.split('\n')) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim(); if (data === '[DONE]') { finished = true; continue; }
          const parsed = JSON.parse(data);
          if (parsed.error) throw Error();
          if (parsed.choices?.[0]?.finish_reason) finished = true;
          const delta = parsed.choices?.[0]?.delta?.content;
          if (typeof delta === 'string') { output += delta; send({ type: 'delta', text: delta }); }
          if (parsed.usage) {
            const tokens = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
            usage = {inputTokens:tokens(parsed.usage.prompt_tokens),outputTokens:tokens(parsed.usage.completion_tokens)};
          }

      }
    }
    if (!finished || !output.trim()) throw Error();
    const actualInput = usage.inputTokens ?? Math.ceil(inputChars / 3.2);
    const actualOutput = usage.outputTokens ?? approxTokens(output);
    reservation.settle(actualInput + actualOutput, true, {
      inputTokens:actualInput, outputTokens:actualOutput,
      estimated: usage.inputTokens === undefined || usage.outputTokens === undefined
    });
    send({ type: 'done', model, usage: { inputTokens: actualInput, outputTokens: actualOutput } });
  } catch { reservation.uncertain(); if (!controller.signal.aborted) send({ type: 'error', error: 'جریان پاسخ مدل قطع شد.' }); }
  finally { res.end(); reader.releaseLock(); }
});

app.use('/api', (_req, res) => res.status(404).json({error:'مسیر API یافت نشد.'}));
app.use((error: any, _req: Request, res: Response, next: express.NextFunction) => {
  if (res.headersSent) { next(error); return; }
  const status = error?.status === 413 ? 413 : error?.status === 400 ? 400 : 500;
  res.status(status).json({error: status === 413 ? 'حجم درخواست بیش از حد مجاز است.' : status === 400 ? 'ساختار درخواست معتبر نیست.' : 'خطای داخلی سرور.'});
});

// Public content is rendered in the initial HTML for visitors and crawlers.
const publicOrigin = (req: Request) => {
  const configured = process.env.SITE_URL;
  const url = new URL(configured || `${req.protocol}://${req.get('host')}`);
  return url.origin;
};
const xmlEscape = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[character]!));
app.get('/sitemap.xml', (req, res) => {
  const origin = xmlEscape(publicOrigin(req));
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', ...publicPaths].map(route => `<url><loc>${origin}${route}</loc></url>`).join('')}</urlset>`);
});
app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /login\nDisallow: /register\nSitemap: ${publicOrigin(req)}/sitemap.xml\n`);
});

async function startServer() {
  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.get(publicPaths, async (req, res, next) => {
      try {
        const route = req.path.replace(/\/+$/, '');
        if (req.path !== route) { res.redirect(301, route + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '')); return; }
        const template = await vite.transformIndexHtml(req.originalUrl, fs.readFileSync('index.html', 'utf8'));
        const renderer = await vite.ssrLoadModule('/src/public/render.tsx');
        res.type('html').send(renderer.renderPublicHtml(template, route).replaceAll(renderer.ORIGIN_PLACEHOLDER, renderer.escapeHtml(publicOrigin(req))));
      } catch (error) { vite.ssrFixStacktrace(error as Error); next(error); }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.get(publicPaths, (req, res, next) => {
      const route = req.path.replace(/\/+$/, '');
      if (req.path !== route) { res.redirect(301, route + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '')); return; }
      const file = path.join(distPath, route, 'index.html');
      if (!fs.existsSync(file)) { next(); return; }
      res.type('html').send(fs.readFileSync(file, 'utf8').replaceAll('__PUBLIC_SITE_ORIGIN__', xmlEscape(publicOrigin(req))));
    });
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) res.sendFile(indexHtml);
      else res.status(404).send('Build output not found.');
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
