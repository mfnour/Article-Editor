import { readFileSync } from 'node:fs';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DatabaseSync } from 'node:sqlite';

let database: DatabaseSync;
export function configureAuth(db: DatabaseSync) {
  database = db;
  db.exec('CREATE TABLE IF NOT EXISTS registered_users (username TEXT PRIMARY KEY, salt TEXT NOT NULL, hash TEXT NOT NULL, profile TEXT NOT NULL)');
}
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const readUsers = () => JSON.parse(readFileSync('users', 'utf8')) as Array<{username: string; salt: string; hash: string}>;
const credential = (user: {salt: string; hash: string}) => digest(user.salt + ':' + user.hash);
const attempts = new Map<string, { count: number; until: number }>();
const challenges = new Map<string, { answer: string; expires: number }>();
const cookies = (req: Request) => Object.fromEntries((req.headers.cookie || '').split(';').map(part => part.trim().split('=')));
function findUser(username: string) {
  const registered = database.prepare('SELECT username, salt, hash FROM registered_users WHERE username=?').get(username) as {username:string;salt:string;hash:string}|undefined;
  if (registered) return registered;
  try { return readUsers().find(u => u.username === username); } catch { return undefined; }
}
export function captcha(_req: Request, res: Response) {
  for (const [id, item] of challenges) if (item.expires < Date.now()) challenges.delete(id);
  const first = 2 + randomBytes(1)[0] % 8;
  const second = 1 + randomBytes(1)[0] % 7;
  const id = randomBytes(24).toString('hex');
  challenges.set(id, { answer: String(first + second), expires: Date.now() + 5 * 60_000 });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ id, question: `${first} + ${second} = ؟` });
}
function checkCaptcha(body: any) {
  const id = String(body?.captchaId || '');
  const item = challenges.get(id);
  challenges.delete(id);
  return !!item && item.expires > Date.now() && String(body?.captchaAnswer || '').trim() === item.answer;
}
export function currentUser(req: Request) {
  const token = cookies(req).article_session;
  if (!token) return null;
  const session = database.prepare('SELECT * FROM sessions WHERE token_hash=?').get(digest(token)) as {username:string;expires:number;credential:string}|undefined;
  if (!session) return null;
  const user = findUser(session.username);
  if (Number(session.expires) > Date.now() && user && credential(user) === session.credential) return user.username;
  database.prepare('DELETE FROM sessions WHERE token_hash=?').run(digest(token));
  return null;
}
export function requireUser(req: Request, res: Response, next: NextFunction) {
  if (!currentUser(req)) { res.status(401).json({ error: 'برای ادامه وارد حساب شوید.' }); return; }
  next();
}
function openSession(req: Request, res: Response, user: {username:string;salt:string;hash:string}) {
  const token = randomBytes(32).toString('hex');
  database.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
  database.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(digest(token), user.username, credential(user), Date.now() + 8 * 60 * 60_000);
  res.setHeader('Set-Cookie', `article_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${req.secure || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
  res.json({ username: user.username });
}
export function login(req: Request, res: Response) {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const key = req.ip || 'unknown';
  const attempt = attempts.get(key) || { count: 0, until: 0 };
  if (attempt.until > Date.now()) { res.status(429).json({ error: 'چند دقیقه دیگر دوباره تلاش کنید.' }); return; }
  if (!checkCaptcha(req.body)) { res.status(400).json({ error: 'پاسخ کپچا نادرست یا منقضی شده است.' }); return; }
  const user = findUser(username);
  let valid = false;
  if (user && password.length <= 1024) {
    const actual = scryptSync(password, Buffer.from(user.salt, 'hex'), 64);
    const expected = Buffer.from(user.hash, 'hex');
    valid = actual.length === expected.length && timingSafeEqual(actual, expected);
  }
  if (!valid || !user) {
    attempt.count++;
    if (attempt.count >= 5) { attempt.count = 0; attempt.until = Date.now() + 5 * 60_000; }
    attempts.set(key, attempt);
    res.status(401).json({ error: 'نام کاربری یا رمز عبور درست نیست.' }); return;
  }
  attempts.delete(key);
  openSession(req, res, user);
}
export function register(req: Request, res: Response) {
  if (!checkCaptcha(req.body)) { res.status(400).json({ error: 'پاسخ کپچا نادرست یا منقضی شده است.' }); return; }
  const { role, fullName, username, password, university, field, level, nationalId } = req.body || {};
  const values = [role, fullName, username, password, university, field, level, nationalId];
  if (values.some(value => typeof value !== 'string' || !value.trim() || value.length > 160) || !['student','professor'].includes(role) || password.length < 8 || !/^[a-zA-Z0-9_.-]{3,40}$/.test(username) || !/^\d{10}$/.test(nationalId)) {
    res.status(400).json({ error: 'اطلاعات ثبت‌نام را کامل و با قالب درست وارد کنید.' }); return;
  }
  if (findUser(username)) { res.status(409).json({ error: 'این نام کاربری قبلاً ثبت شده است.' }); return; }
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, Buffer.from(salt, 'hex'), 64).toString('hex');
  try {
    database.prepare('INSERT INTO registered_users (username,salt,hash,profile) VALUES (?,?,?,?)').run(username, salt, hash, JSON.stringify({role, fullName, university, field, level, nationalId}));
    openSession(req, res, {username,salt,hash});
  } catch { res.status(409).json({ error: 'ثبت‌نام انجام نشد. دوباره تلاش کنید.' }); }
}
export function logout(req: Request, res: Response) {
  const token = cookies(req).article_session;
  if (token) database.prepare('DELETE FROM sessions WHERE token_hash=?').run(digest(token));
  res.setHeader('Set-Cookie', 'article_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  res.json({ ok: true });
}
