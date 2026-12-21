import { readFileSync } from 'node:fs';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

const sessions = new Map<string, { username: string; expires: number }>();
const attempts = new Map<string, { count: number; until: number }>();
const userFile = 'users';
const cookies = (req: Request) => Object.fromEntries((req.headers.cookie || '').split(';').map(part => part.trim().split('=')));

export function currentUser(req: Request) {
  const token = cookies(req).article_session;
  const session = token && sessions.get(token);
  if (!session) return null;
  if (session.expires < Date.now()) { sessions.delete(token); return null; }
  return session.username;
}

export function requireUser(req: Request, res: Response, next: NextFunction) {
  if (!currentUser(req)) { res.status(401).json({ error: 'برای ادامه وارد حساب شوید.' }); return; }
  next();
}

export function login(req: Request, res: Response) {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const key = req.ip || 'unknown';
  const attempt = attempts.get(key) || { count: 0, until: 0 };
  if (attempt.until > Date.now()) { res.status(429).json({ error: 'چند دقیقه دیگر دوباره تلاش کنید.' }); return; }
  let valid = false;
  try {
    const users = JSON.parse(readFileSync(userFile, 'utf8')) as Array<{ username: string; salt: string; hash: string }>;
    const user = users.find(item => item.username === username);
    if (user && password.length <= 1024) {
      const actual = scryptSync(password, Buffer.from(user.salt, 'hex'), 64);
      const expected = Buffer.from(user.hash, 'hex');
      valid = actual.length === expected.length && timingSafeEqual(actual, expected);
    }
  } catch { /* Invalid user file prevents access. */ }
  if (!valid) {
    attempt.count++;
    if (attempt.count >= 5) { attempt.count = 0; attempt.until = Date.now() + 5 * 60_000; }
    attempts.set(key, attempt);
    res.status(401).json({ error: 'نام کاربری یا رمز عبور درست نیست.' }); return;
  }
  attempts.delete(key);
  const token = randomBytes(32).toString('hex');
  sessions.set(token, { username, expires: Date.now() + 8 * 60 * 60_000 });
  res.setHeader('Set-Cookie', `article_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${req.secure || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
  res.json({ username });
}

export function logout(req: Request, res: Response) {
  sessions.delete(cookies(req).article_session);
  res.setHeader('Set-Cookie', 'article_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  res.json({ ok: true });
}
