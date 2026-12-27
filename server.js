// backend/usage-policy.ts
import { readFileSync } from "node:fs";
function accountLimits(username) {
  const users = JSON.parse(readFileSync("users", "utf8"));
  const user = users.find((item) => item.username === username);
  if (!user) throw Error("Account not found");
  const limits = user.limits ?? {};
  const read2 = (field, fallback) => {
    const value = limits[field];
    if (value === void 0) return fallback;
    if (!Number.isSafeInteger(value) || value < 0) throw Error("Invalid account limits");
    return value;
  };
  return {
    dailyTokenLimit: read2("dailyTokenLimit", 6e4),
    dailyMessageLimit: read2("dailyMessageLimit", 100)
  };
}
function effectiveLimits(admin, ...preferences) {
  const result = { ...admin };
  for (const settings of preferences) {
    for (const field of ["dailyTokenLimit", "dailyMessageLimit"]) {
      const value = settings?.[field];
      if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
        result[field] = Math.min(result[field], value);
      }
    }
  }
  return result;
}

// backend/database.ts
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
function openAppDatabase(file) {
  mkdirSync(dirname(file), { recursive: true, mode: 448 });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS workspaces (
      username TEXT PRIMARY KEY, state TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, username TEXT NOT NULL, credential TEXT NOT NULL, expires INTEGER NOT NULL
    );
  `);
  return db;
}

// backend/workspace.ts
var MAX_WORKSPACE_BYTES = 25 * 1024 * 1024;
var object = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var strings = (v) => Array.isArray(v) && v.every((x) => typeof x === "string");
var optionalStrings = (v, fields) => fields.every((f) => v[f] === void 0 || typeof v[f] === "string");
var records = (v, fields) => Array.isArray(v) && v.every((x) => object(x) && typeof x.id === "string" && fields.every((f) => typeof x[f] === "string"));
function validWorkspace(s) {
  if (!object(s)) return false;
  return records(s.chats, ["title", "modelId", "createdAt", "updatedAt"]) && s.chats.every((c) => optionalStrings(c, ["libraryId", "categoryId", "journalId", "formatId", "levelId", "articleTypeId"]) && records(c.messages, ["content", "createdAt", "role"]) && c.messages.every((m) => ["user", "assistant"].includes(m.role) && (m.draft === void 0 || object(m.draft) && typeof m.draft.title === "string" && typeof m.draft.content === "string") && (m.attachments === void 0 || records(m.attachments, ["name", "mimeType", "kind"]) && m.attachments.every((a) => ["image", "pdf", "document", "spreadsheet", "note"].includes(a.kind) && optionalStrings(a, ["data", "extractedText", "previewUrl"]))))) && records(s.libraries, ["name"]) && s.libraries.every((l) => records(l.categories, ["name"])) && records(s.journals, ["name", "publisher", "discipline", "citationStyle", "constraints", "template"]) && s.journals.every((j) => strings(j.sections) && Number.isFinite(j.wordLimit) && Number.isFinite(j.abstractWordLimit)) && records(s.formats, ["name", "structure", "description"]) && records(s.levels, ["name", "toneGuideline", "rigorNote"]) && records(s.articleTypes, ["name", "purpose"]) && s.articleTypes.every((t) => strings(t.recommendedSections)) && records(s.skills, ["name", "filename", "content"]) && s.skills.every((v) => typeof v.enabled === "boolean") && records(s.usageLogs, ["timestamp", "chatId", "chatTitle", "modelId"]) && s.usageLogs.every((l) => ["inputTokens", "outputTokens", "quotaUnits"].every((f) => Number.isFinite(l[f]) && l[f] >= 0)) && (s.activeChatId === null || typeof s.activeChatId === "string") && ["light", "dark"].includes(s.theme) && object(s.usageSettings) && ["dailyTokenLimit", "dailyMessageLimit"].every((f) => Number.isSafeInteger(s.usageSettings[f]) && s.usageSettings[f] >= 0);
}
function workspaceStore(db) {
  return {
    get(username) {
      const row = db.prepare("SELECT * FROM workspaces WHERE username = ?").get(username);
      return row ? { state: JSON.parse(String(row.state)), version: Number(row.version), updatedAt: String(row.updated_at) } : { state: null, version: 0, updatedAt: null };
    },
    put(username, version, state) {
      const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      db.exec("BEGIN IMMEDIATE");
      try {
        if (this.get(username).version !== version) {
          db.exec("COMMIT");
          return null;
        }
        const result = db.prepare(`INSERT INTO workspaces VALUES (?, ?, 1, ?)
        ON CONFLICT(username) DO UPDATE SET state=excluded.state, version=version+1, updated_at=excluded.updated_at
        WHERE version=?`).run(username, JSON.stringify(state), updatedAt, version);
        const saved = result.changes ? this.get(username) : null;
        db.exec("COMMIT");
        return saved;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
  };
}

// backend/auth.ts
import { readFileSync as readFileSync2 } from "node:fs";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
var database;
function configureAuth(db) {
  database = db;
  db.exec("CREATE TABLE IF NOT EXISTS registered_users (username TEXT PRIMARY KEY, salt TEXT NOT NULL, hash TEXT NOT NULL, profile TEXT NOT NULL)");
}
var digest = (value) => createHash("sha256").update(value).digest("hex");
var readUsers = () => JSON.parse(readFileSync2("users", "utf8"));
var credential = (user) => digest(user.salt + ":" + user.hash);
var attempts = /* @__PURE__ */ new Map();
var challenges = /* @__PURE__ */ new Map();
var cookies = (req) => Object.fromEntries((req.headers.cookie || "").split(";").map((part) => part.trim().split("=")));
function findUser(username) {
  const registered = database.prepare("SELECT username, salt, hash FROM registered_users WHERE username=?").get(username);
  if (registered) return registered;
  try {
    return readUsers().find((u) => u.username === username);
  } catch {
    return void 0;
  }
}
function captcha(_req, res) {
  for (const [id2, item] of challenges) if (item.expires < Date.now()) challenges.delete(id2);
  const first = 2 + randomBytes(1)[0] % 8;
  const second = 1 + randomBytes(1)[0] % 7;
  const id = randomBytes(24).toString("hex");
  challenges.set(id, { answer: String(first + second), expires: Date.now() + 5 * 6e4 });
  res.setHeader("Cache-Control", "no-store");
  res.json({ id, question: `${first} + ${second} = \u061F` });
}
function checkCaptcha(body) {
  const id = String(body?.captchaId || "");
  const item = challenges.get(id);
  challenges.delete(id);
  return !!item && item.expires > Date.now() && String(body?.captchaAnswer || "").trim() === item.answer;
}
function currentUser(req) {
  const token = cookies(req).article_session;
  if (!token) return null;
  const session = database.prepare("SELECT * FROM sessions WHERE token_hash=?").get(digest(token));
  if (!session) return null;
  const user = findUser(session.username);
  if (Number(session.expires) > Date.now() && user && credential(user) === session.credential) return user.username;
  database.prepare("DELETE FROM sessions WHERE token_hash=?").run(digest(token));
  return null;
}
function requireUser(req, res, next) {
  if (!currentUser(req)) {
    res.status(401).json({ error: "\u0628\u0631\u0627\u06CC \u0627\u062F\u0627\u0645\u0647 \u0648\u0627\u0631\u062F \u062D\u0633\u0627\u0628 \u0634\u0648\u06CC\u062F." });
    return;
  }
  next();
}
function openSession(req, res, user) {
  const token = randomBytes(32).toString("hex");
  database.prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
  database.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(digest(token), user.username, credential(user), Date.now() + 8 * 60 * 6e4);
  res.setHeader("Set-Cookie", `article_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${req.secure || req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}`);
  res.json({ username: user.username });
}
function login(req, res) {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const key = req.ip || "unknown";
  const attempt = attempts.get(key) || { count: 0, until: 0 };
  if (attempt.until > Date.now()) {
    res.status(429).json({ error: "\u0686\u0646\u062F \u062F\u0642\u06CC\u0642\u0647 \u062F\u06CC\u06AF\u0631 \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F." });
    return;
  }
  if (!checkCaptcha(req.body)) {
    res.status(400).json({ error: "\u067E\u0627\u0633\u062E \u06A9\u067E\u0686\u0627 \u0646\u0627\u062F\u0631\u0633\u062A \u06CC\u0627 \u0645\u0646\u0642\u0636\u06CC \u0634\u062F\u0647 \u0627\u0633\u062A." });
    return;
  }
  const user = findUser(username);
  let valid = false;
  if (user && password.length <= 1024) {
    const actual = scryptSync(password, Buffer.from(user.salt, "hex"), 64);
    const expected = Buffer.from(user.hash, "hex");
    valid = actual.length === expected.length && timingSafeEqual(actual, expected);
  }
  if (!valid || !user) {
    attempt.count++;
    if (attempt.count >= 5) {
      attempt.count = 0;
      attempt.until = Date.now() + 5 * 6e4;
    }
    attempts.set(key, attempt);
    res.status(401).json({ error: "\u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC \u06CC\u0627 \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u062F\u0631\u0633\u062A \u0646\u06CC\u0633\u062A." });
    return;
  }
  attempts.delete(key);
  openSession(req, res, user);
}
function register(req, res) {
  if (!checkCaptcha(req.body)) {
    res.status(400).json({ error: "\u067E\u0627\u0633\u062E \u06A9\u067E\u0686\u0627 \u0646\u0627\u062F\u0631\u0633\u062A \u06CC\u0627 \u0645\u0646\u0642\u0636\u06CC \u0634\u062F\u0647 \u0627\u0633\u062A." });
    return;
  }
  const { role, fullName, username, password, university, field, level, nationalId } = req.body || {};
  const values = [role, fullName, username, password, university, field, level, nationalId];
  if (values.some((value) => typeof value !== "string" || !value.trim() || value.length > 160) || !["student", "professor"].includes(role) || password.length < 8 || !/^[a-zA-Z0-9_.-]{3,40}$/.test(username) || !/^\d{10}$/.test(nationalId)) {
    res.status(400).json({ error: "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u062B\u0628\u062A\u200C\u0646\u0627\u0645 \u0631\u0627 \u06A9\u0627\u0645\u0644 \u0648 \u0628\u0627 \u0642\u0627\u0644\u0628 \u062F\u0631\u0633\u062A \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F." });
    return;
  }
  if (findUser(username)) {
    res.status(409).json({ error: "\u0627\u06CC\u0646 \u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0642\u0628\u0644\u0627\u064B \u062B\u0628\u062A \u0634\u062F\u0647 \u0627\u0633\u062A." });
    return;
  }
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, Buffer.from(salt, "hex"), 64).toString("hex");
  try {
    database.prepare("INSERT INTO registered_users (username,salt,hash,profile) VALUES (?,?,?,?)").run(username, salt, hash, JSON.stringify({ role, fullName, university, field, level, nationalId }));
    openSession(req, res, { username, salt, hash });
  } catch {
    res.status(409).json({ error: "\u062B\u0628\u062A\u200C\u0646\u0627\u0645 \u0627\u0646\u062C\u0627\u0645 \u0646\u0634\u062F. \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F." });
  }
}
function logout(req, res) {
  const token = cookies(req).article_session;
  if (token) database.prepare("DELETE FROM sessions WHERE token_hash=?").run(digest(token));
  res.setHeader("Set-Cookie", "article_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0");
  res.json({ ok: true });
}

// backend/quota.ts
import { DatabaseSync as DatabaseSync2 } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdirSync as mkdirSync2 } from "node:fs";
import { dirname as dirname2 } from "node:path";
function openQuotaLedger(file) {
  mkdirSync2(dirname2(file), { recursive: true, mode: 448 });
  const db = new DatabaseSync2(file);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS daily_usage (
      day TEXT NOT NULL, client TEXT NOT NULL, tokens INTEGER NOT NULL, requests INTEGER NOT NULL,
      PRIMARY KEY(day, client)
    );
    CREATE TABLE IF NOT EXISTS usage_requests (
      id TEXT PRIMARY KEY, day TEXT NOT NULL, client TEXT NOT NULL, model TEXT NOT NULL,
      timestamp TEXT NOT NULL, tokens INTEGER NOT NULL, input_tokens INTEGER NOT NULL,
      output_tokens INTEGER NOT NULL, status TEXT NOT NULL, estimated INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS usage_client_day ON usage_requests(client, day, timestamp);
  `);
  const read2 = db.prepare("SELECT tokens, requests FROM daily_usage WHERE day = ? AND client = ?");
  const reserve = db.prepare(`INSERT INTO daily_usage VALUES (?, ?, ?, 1)
    ON CONFLICT(day, client) DO UPDATE SET tokens = tokens + excluded.tokens, requests = requests + 1`);
  const adjust = db.prepare("UPDATE daily_usage SET tokens = max(0,tokens + ?), requests = max(0,requests + ?) WHERE day = ? AND client = ?");
  return {
    report(day, client) {
      const row = read2.get(day, client);
      const models = db.prepare(`SELECT model, sum(tokens) AS tokens, count(*) AS requests
        FROM usage_requests WHERE client=? AND day=? AND status <> 'rejected' GROUP BY model ORDER BY tokens DESC`).all(client, day);
      const recent = db.prepare(`SELECT id, model, timestamp, tokens, input_tokens AS inputTokens,
        output_tokens AS outputTokens, status, estimated
        FROM usage_requests WHERE client=? ORDER BY timestamp DESC, rowid DESC LIMIT 50`).all(client);
      const days = db.prepare(`SELECT day, tokens, requests FROM daily_usage
        WHERE client=? AND day >= date(?, '-6 days') AND day <= ? ORDER BY day`).all(client, day, day);
      return {
        tokens: Number(row?.tokens ?? 0),
        requests: Number(row?.requests ?? 0),
        models,
        recent,
        days
      };
    },
    reserve(day, client, input, desired, cap, requestCap, globalCap = Number.MAX_SAFE_INTEGER, model2 = "unknown") {
      db.exec("BEGIN IMMEDIATE");
      try {
        const row = read2.get(day, client);
        const global = read2.get(day, "*");
        const output = Math.min(
          desired,
          cap - Number(row?.tokens ?? 0) - input,
          globalCap - Number(global?.tokens ?? 0) - input
        );
        if (output < 1 || Number(row?.requests ?? 0) >= requestCap) {
          db.exec("COMMIT");
          return null;
        }
        const id = randomUUID();
        reserve.run(day, client, input + output);
        reserve.run(day, "*", input + output);
        db.prepare("INSERT INTO usage_requests VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)").run(id, day, client, model2, (/* @__PURE__ */ new Date()).toISOString(), input + output, input, output, "reserved");
        db.exec("COMMIT");
        return {
          output,
          settle(tokens, charged = true, details) {
            if (!Number.isSafeInteger(tokens) || tokens < 0) throw Error("Invalid token usage");
            db.exec("BEGIN IMMEDIATE");
            try {
              const request = db.prepare("SELECT status FROM usage_requests WHERE id=?").get(id);
              if (request?.status !== "reserved") {
                db.exec("COMMIT");
                return;
              }
              const total = charged ? tokens : 0;
              adjust.run(total - input - output, charged ? 0 : -1, day, client);
              adjust.run(total - input - output, charged ? 0 : -1, day, "*");
              db.prepare(`UPDATE usage_requests SET tokens=?, input_tokens=?, output_tokens=?,
                status=?, estimated=? WHERE id=?`).run(
                total,
                charged ? details?.inputTokens ?? total : 0,
                charged ? details?.outputTokens ?? 0 : 0,
                charged ? "completed" : "rejected",
                details?.estimated === false ? 0 : 1,
                id
              );
              db.exec("COMMIT");
            } catch (error) {
              db.exec("ROLLBACK");
              throw error;
            }
          },
          uncertain() {
            db.prepare("UPDATE usage_requests SET status='uncertain' WHERE id=? AND status='reserved'").run(id);
          }
        };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => db.close()
  };
}

// server.ts
import dotenv from "dotenv";
import express from "express";
import path from "path";
import fs from "fs";
import mammoth from "mammoth";
import * as XLSX from "xlsx";

// src/data/defaults.ts
var DEFAULT_MODEL_ID = "gapgpt/deepseek-v4.1-flash";
var model = (id, name, use, level, tier, rank, inputLimit, outputLimit, vision = false) => ({
  id,
  apiModel: id,
  name,
  coreUseCase: use,
  intelligenceLevel: level,
  powerTier: tier,
  powerRank: rank,
  quotaMultiplier: rank,
  inputLimit,
  outputLimit,
  vision
});
var AI_MODELS = [
  model("gpt-6.3-astra", "GPT-6.3-Astra", "\u062A\u062D\u0644\u06CC\u0644 \u0627\u0633\u062A\u062F\u0644\u0627\u0644\u200C\u0647\u0627\u06CC \u067E\u06CC\u0686\u06CC\u062F\u0647 \u0648 \u062F\u0627\u0648\u0631\u06CC \u0645\u0642\u0627\u0644\u0647", "\u062A\u062D\u0644\u06CC\u0644 \u0641\u0648\u0642 \u067E\u06CC\u0634\u0631\u0641\u062A\u0647 \u06F4.\u06F0", "\u0639\u0627\u0644\u06CC", 5, 2e4, 3200),
  model("claude-opus-5-5", "Claude-Opus-5-5", "\u0646\u06AF\u0627\u0631\u0634 \u0645\u062A\u0648\u0646 \u0639\u0644\u0645\u06CC \u0628\u0633\u06CC\u0627\u0631 \u062F\u0642\u06CC\u0642 \u0648 \u0639\u0645\u06CC\u0642", "\u0646\u06AF\u0627\u0631\u0634 \u062A\u062E\u0635\u0635\u06CC \u06F3.\u06F5", "\u0639\u0627\u0644\u06CC", 5, 2e4, 3200, true),
  model("gpt-6.2-sol", "GPT-6.2-Sol", "\u0627\u0633\u062A\u062F\u0644\u0627\u0644 \u0645\u0646\u0637\u0642\u06CC \u0648 \u0633\u0627\u062E\u062A\u0627\u0631\u062F\u0647\u06CC \u0628\u0647 \u0645\u0642\u0627\u0644\u0647", "\u062A\u062D\u0644\u06CC\u0644 \u067E\u06CC\u0634\u0631\u0641\u062A\u0647 \u06F3.\u06F0", "\u062E\u0648\u0628", 4, 18e3, 2600),
  model("gemini-4-argon", "Gemini-4-Argon", "\u062A\u062D\u0644\u06CC\u0644 \u062F\u0627\u062F\u0647\u200C\u0647\u0627\u06CC \u0686\u0646\u062F\u0648\u062C\u0647\u06CC \u0648 \u0633\u0646\u06AF\u06CC\u0646", "\u062A\u062D\u0644\u06CC\u0644 \u0686\u0646\u062F\u062C\u0627\u0646\u0628\u0647 \u06F3.\u06F0", "\u062E\u0648\u0628", 4, 18e3, 2600, true),
  model("claude-sonnet-5-5", "Claude-Sonnet-5-5", "\u0628\u0627\u0632\u0646\u0648\u06CC\u0633\u06CC \u062D\u0631\u0641\u0647\u200C\u0627\u06CC \u0648 \u0627\u0635\u0644\u0627\u062D \u0644\u062D\u0646", "\u0648\u06CC\u0631\u0627\u06CC\u0634 \u067E\u06CC\u0634\u0631\u0641\u062A\u0647 \u06F2.\u06F5", "\u062E\u0648\u0628", 4, 16e3, 2200, true),
  model("gpt-6.1-terra", "GPT-6.1-Terra", "\u062A\u062F\u0648\u06CC\u0646 \u067E\u06CC\u0634\u200C\u0646\u0648\u06CC\u0633 \u0648 \u0646\u06AF\u0627\u0631\u0634 \u0628\u062E\u0634\u200C\u0647\u0627", "\u0646\u06AF\u0627\u0631\u0634 \u0627\u0633\u062A\u0627\u0646\u062F\u0627\u0631\u062F \u06F2.\u06F0", "\u0645\u062A\u0648\u0633\u0637", 3, 16e3, 2200),
  model("deepseek-v4-pro", "DeepSeek-V4-Pro", "\u067E\u0631\u062F\u0627\u0632\u0634 \u0633\u0646\u06AF\u06CC\u0646 \u0628\u0627 \u0647\u0632\u06CC\u0646\u0647 \u06A9\u0646\u062A\u0631\u0644\u200C\u0634\u062F\u0647", "\u062A\u062D\u0644\u06CC\u0644 \u0645\u062A\u0648\u0633\u0637 \u06F2.\u06F0", "\u0645\u062A\u0648\u0633\u0637", 3, 16e3, 2200),
  model("gpt-6-luna", "GPT-6-Luna", "\u0627\u0635\u0644\u0627\u062D \u06AF\u0631\u0627\u0645\u0631\u06CC \u0648 \u0648\u06CC\u0631\u0627\u0633\u062A\u0627\u0631\u06CC \u0633\u0631\u06CC\u0639", "\u0648\u06CC\u0631\u0627\u06CC\u0634 \u0627\u0633\u062A\u0627\u0646\u062F\u0627\u0631\u062F \u06F1.\u06F5", "\u0633\u0628\u06A9", 2, 12e3, 1400),
  model("claude-haiku-5-5", "Claude-Haiku-5-5", "\u062E\u0644\u0627\u0635\u0647\u200C\u0633\u0627\u0632\u06CC \u0648 \u0627\u0633\u062A\u062E\u0631\u0627\u062C \u0646\u06A9\u0627\u062A", "\u062E\u0644\u0627\u0635\u0647\u200C\u0633\u0627\u0632\u06CC \u06F1.\u06F0", "\u0633\u0628\u06A9", 2, 12e3, 1400, true),
  model("gemini-3.5-flash-lite", "Gemini-Flash", "\u06A9\u0627\u0631\u0647\u0627\u06CC \u0628\u0633\u06CC\u0627\u0631 \u0633\u0631\u06CC\u0639 \u0648 \u062D\u062C\u06CC\u0645", "\u067E\u0631\u062F\u0627\u0632\u0634 \u067E\u0627\u06CC\u0647 \u06F0.\u06F5", "\u06A9\u0645", 1, 1e4, 1e3),
  model("gpt-5.4-nano", "GPT-Flash (Nano)", "\u06A9\u0627\u0631\u0647\u0627\u06CC \u0628\u0633\u06CC\u0627\u0631 \u0633\u0631\u06CC\u0639 \u0648 \u062D\u062C\u06CC\u0645", "\u067E\u0631\u062F\u0627\u0632\u0634 \u067E\u0627\u06CC\u0647 \u06F0.\u06F5", "\u06A9\u0645", 1, 1e4, 1e3),
  model("gapgpt/deepseek-v4.1-flash", "DeepSeek-V4.1-Flash (\u0627\u06CC\u0631\u0627\u0646)", "\u0686\u062A \u0648 \u067E\u06CC\u0634\u200C\u0646\u0648\u06CC\u0633 \u0627\u0642\u062A\u0635\u0627\u062F\u06CC", "\u067E\u0631\u062F\u0627\u0632\u0634 \u0633\u0631\u06CC\u0639 \u06F1.\u06F0", "\u0633\u0628\u06A9", 2, 12e3, 1400)
];

// src/utils/modelRouter.ts
function selectModelForPrompt(text, attachments = []) {
  const prompt = text.toLocaleLowerCase("fa-IR");
  const hasImage = attachments.some((a) => a.kind === "image");
  if (hasImage && (/چندوجهی|تحلیل داده|نمودار|جدول|سنگین/.test(prompt) || attachments.length > 1))
    return { modelId: "gemini-4-argon", reason: "\u062A\u062D\u0644\u06CC\u0644 \u0686\u0646\u062F\u0648\u062C\u0647\u06CC \u06CC\u0627 \u0633\u0646\u06AF\u06CC\u0646 \u062A\u0635\u0648\u06CC\u0631 \u0648 \u062F\u0627\u062F\u0647" };
  if (hasImage) return { modelId: "claude-haiku-5-5", reason: "\u067E\u06CC\u0648\u0633\u062A \u062A\u0635\u0648\u06CC\u0631\u06CC \u0628\u0627 \u0645\u062F\u0644 \u062F\u0627\u0631\u0627\u06CC \u0648\u0631\u0648\u062F\u06CC \u062A\u0635\u0648\u06CC\u0631" };
  if (/داوری مقاله|نقد عمیق|استدلال پیچیده|peer.?review/.test(prompt))
    return { modelId: "gpt-6.3-astra", reason: "\u062F\u0627\u0648\u0631\u06CC \u0648 \u062A\u062D\u0644\u06CC\u0644 \u0627\u0633\u062A\u062F\u0644\u0627\u0644 \u067E\u06CC\u0686\u06CC\u062F\u0647" };
  if (/نگارش (?:علمی )?بسیار دقیق|نگارش تخصصی عمیق|متن علمی عمیق/.test(prompt))
    return { modelId: "claude-opus-5-5", reason: "\u0646\u06AF\u0627\u0631\u0634 \u062A\u062E\u0635\u0635\u06CC \u0639\u0645\u06CC\u0642" };
  if (/استدلال منطقی|ساختاردهی مقاله|ساختار مقاله/.test(prompt))
    return { modelId: "gpt-6.2-sol", reason: "\u0627\u0633\u062A\u062F\u0644\u0627\u0644 \u0648 \u0633\u0627\u062E\u062A\u0627\u0631\u062F\u0647\u06CC" };
  if (/بازنویسی|اصلاح لحن|سبک علمی|rewrite|tone/.test(prompt))
    return { modelId: "claude-sonnet-5-5", reason: "\u0628\u0627\u0632\u0646\u0648\u06CC\u0633\u06CC \u0648 \u0627\u0635\u0644\u0627\u062D \u0644\u062D\u0646" };
  if (/پردازش سنگین|تحلیل حجیم با هزینه|deepseek pro/.test(prompt))
    return { modelId: "deepseek-v4-pro", reason: "\u067E\u0631\u062F\u0627\u0632\u0634 \u0633\u0646\u06AF\u06CC\u0646 \u0628\u0627 \u0647\u0632\u06CC\u0646\u0647 \u06A9\u0646\u062A\u0631\u0644\u200C\u0634\u062F\u0647" };
  if (/پیش‌نویس|نگارش بخش|تدوین بخش|draft/.test(prompt) || prompt.length > 5e3)
    return { modelId: "gpt-6.1-terra", reason: "\u0646\u06AF\u0627\u0631\u0634 \u0628\u062E\u0634\u200C\u0647\u0627 \u0648 \u0645\u062A\u0646 \u0628\u0644\u0646\u062F" };
  if (/اصلاح گرامر|غلط(?:‌| )?گیری|ویراستاری سریع|grammar/.test(prompt))
    return { modelId: "gpt-6-luna", reason: "\u0648\u06CC\u0631\u0627\u0633\u062A\u0627\u0631\u06CC \u0633\u0631\u06CC\u0639" };
  if (/خلاصه|نکات کلیدی|استخراج نکات|summari[sz]/.test(prompt))
    return { modelId: "claude-haiku-5-5", reason: "\u062E\u0644\u0627\u0635\u0647\u200C\u0633\u0627\u0632\u06CC \u0648 \u0627\u0633\u062A\u062E\u0631\u0627\u062C" };
  if (/gpt.flash|gpt nano/i.test(prompt)) return { modelId: "gpt-5.4-nano", reason: "\u067E\u0631\u062F\u0627\u0632\u0634 \u067E\u0627\u06CC\u0647\u0654 \u0633\u0631\u06CC\u0639 \u0628\u0627 GPT Nano" };
  if (/پردازش سریع و حجیم|کارهای حجیم سریع|gemini.flash/.test(prompt))
    return { modelId: "gemini-3.5-flash-lite", reason: "\u067E\u0631\u062F\u0627\u0632\u0634 \u067E\u0627\u06CC\u0647\u0654 \u0633\u0631\u06CC\u0639" };
  return { modelId: "gapgpt/deepseek-v4.1-flash", reason: "\u0686\u062A \u0645\u0639\u0645\u0648\u0644\u06CC \u0628\u0627 \u0645\u062F\u0644 \u0627\u0642\u062A\u0635\u0627\u062F\u06CC" };
}

// src/public/content.ts
var guides = [
  {
    slug: "scientific-search",
    category: "\u062C\u0633\u062A\u062C\u0648\u06CC \u0645\u0646\u0627\u0628\u0639",
    title: "\u0686\u0637\u0648\u0631 \u062C\u0633\u062A\u062C\u0648\u06CC \u0639\u0644\u0645\u06CC \u0631\u0627 \u0634\u0631\u0648\u0639 \u06A9\u0646\u06CC\u0645\u061F",
    description: "\u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u06AF\u0627\u0645\u200C\u0628\u0647\u200C\u06AF\u0627\u0645 \u062A\u0628\u062F\u06CC\u0644 \u067E\u0631\u0633\u0634 \u067E\u0698\u0648\u0647\u0634 \u0628\u0647 \u06A9\u0644\u06CC\u062F\u0648\u0627\u0698\u0647\u060C \u062B\u0628\u062A \u062C\u0633\u062A\u062C\u0648 \u0648 \u0627\u0646\u062A\u062E\u0627\u0628 \u0645\u0646\u0627\u0628\u0639 \u0645\u0631\u062A\u0628\u0637 \u0628\u0631\u0627\u06CC \u0645\u0631\u0648\u0631 \u067E\u06CC\u0634\u06CC\u0646\u0647.",
    takeaway: "\u062E\u0631\u0648\u062C\u06CC \u06CC\u06A9 \u062C\u0633\u062A\u062C\u0648\u06CC \u062E\u0648\u0628\u060C \u0641\u0647\u0631\u0633\u062A\u06CC \u0637\u0648\u0644\u0627\u0646\u06CC \u0627\u0632 \u0645\u0642\u0627\u0644\u0647\u200C\u0647\u0627 \u0646\u06CC\u0633\u062A\u061B \u0645\u062C\u0645\u0648\u0639\u0647\u200C\u0627\u06CC \u0627\u0632 \u0634\u0648\u0627\u0647\u062F \u0645\u0631\u062A\u0628\u0637 \u0648 \u0645\u0633\u06CC\u0631\u06CC \u0627\u0633\u062A \u06A9\u0647 \u0628\u062A\u0648\u0627\u0646 \u062F\u0648\u0628\u0627\u0631\u0647 \u0622\u0646 \u0631\u0627 \u067E\u06CC\u0645\u0648\u062F.",
    sections: [
      { title: "\u06F1. \u067E\u0631\u0633\u0634 \u0631\u0627 \u067E\u06CC\u0634 \u0627\u0632 \u06A9\u0644\u06CC\u062F\u0648\u0627\u0698\u0647 \u0631\u0648\u0634\u0646 \u06A9\u0646\u06CC\u062F", text: "\u067E\u06CC\u0634 \u0627\u0632 \u0628\u0627\u0632 \u06A9\u0631\u062F\u0646 \u067E\u0627\u06CC\u06AF\u0627\u0647 \u062C\u0633\u062A\u062C\u0648\u060C \u062F\u0631 \u06CC\u06A9 \u062C\u0645\u0644\u0647 \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F \u0686\u0647 \u0686\u06CC\u0632\u06CC \u0631\u0627 \u062F\u0631\u0628\u0627\u0631\u0647 \u0686\u0647 \u06AF\u0631\u0648\u0647 \u06CC\u0627 \u067E\u062F\u06CC\u062F\u0647\u200C\u0627\u06CC \u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u06CC\u062F \u0628\u062F\u0627\u0646\u06CC\u062F. \u062F\u0627\u0645\u0646\u0647 \u0632\u0645\u0627\u0646\u06CC\u060C \u0645\u062D\u06CC\u0637 \u0645\u0637\u0627\u0644\u0639\u0647 \u0648 \u0646\u0648\u0639 \u0634\u0648\u0627\u0647\u062F \u0645\u0648\u0631\u062F\u0646\u06CC\u0627\u0632 \u0631\u0627 \u0645\u0634\u062E\u0635 \u06A9\u0646\u06CC\u062F. \u067E\u0631\u0633\u0634 \u0628\u0633\u06CC\u0627\u0631 \u06A9\u0644\u06CC \u0645\u0639\u0645\u0648\u0644\u0627\u064B \u0628\u0647 \u0646\u062A\u0627\u06CC\u062C\u06CC \u067E\u0631\u0627\u06A9\u0646\u062F\u0647 \u0645\u06CC\u200C\u0631\u0633\u062F\u061B \u067E\u0631\u0633\u0634 \u0631\u0648\u0634\u0646 \u0628\u0647 \u0634\u0645\u0627 \u06A9\u0645\u06A9 \u0645\u06CC\u200C\u06A9\u0646\u062F \u0645\u0639\u06CC\u0627\u0631 \u0627\u0646\u062A\u062E\u0627\u0628 \u0645\u0646\u0628\u0639 \u062F\u0627\u0634\u062A\u0647 \u0628\u0627\u0634\u06CC\u062F." },
      { title: "\u06F2. \u06CC\u06A9 \u0646\u0642\u0634\u0647 \u0627\u0632 \u0645\u0641\u0647\u0648\u0645\u200C\u0647\u0627 \u0628\u0633\u0627\u0632\u06CC\u062F", text: "\u067E\u0631\u0633\u0634 \u0631\u0627 \u0628\u0647 \u062F\u0648 \u06CC\u0627 \u0633\u0647 \u0645\u0641\u0647\u0648\u0645 \u0627\u0635\u0644\u06CC \u062A\u0642\u0633\u06CC\u0645 \u06A9\u0646\u06CC\u062F. \u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u0641\u0647\u0648\u0645\u060C \u0645\u0639\u0627\u062F\u0644 \u0641\u0627\u0631\u0633\u06CC\u060C \u0627\u0646\u06AF\u0644\u06CC\u0633\u06CC\u060C \u0635\u0648\u0631\u062A \u062C\u0645\u0639 \u0648 \u0627\u0635\u0637\u0644\u0627\u062D\u200C\u0647\u0627\u06CC \u0647\u0645\u200C\u0645\u0639\u0646\u0627 \u0631\u0627 \u06CC\u0627\u062F\u062F\u0627\u0634\u062A \u06A9\u0646\u06CC\u062F. \u0648\u0627\u0698\u0647\u200C\u0647\u0627\u06CC \u062A\u062E\u0635\u0635\u06CC \u0645\u0642\u0627\u0644\u0647\u200C\u0647\u0627\u06CC \u0645\u0631\u062A\u0628\u0637 \u0646\u06CC\u0632 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u0646\u062F \u0628\u0647 \u06AF\u0633\u062A\u0631\u0634 \u0627\u06CC\u0646 \u0646\u0642\u0634\u0647 \u06A9\u0645\u06A9 \u06A9\u0646\u0646\u062F. \u0627\u06AF\u0631 \u067E\u0627\u06CC\u06AF\u0627\u0647 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0645\u06CC\u200C\u06A9\u0646\u062F\u060C \u0647\u0645\u200C\u0645\u0639\u0646\u0627\u0647\u0627 \u0631\u0627 \u0628\u0627 OR \u0648 \u0645\u0641\u0647\u0648\u0645\u200C\u0647\u0627\u06CC \u0645\u062A\u0641\u0627\u0648\u062A \u0631\u0627 \u0628\u0627 AND \u062A\u0631\u06A9\u06CC\u0628 \u06A9\u0646\u06CC\u062F." },
      { title: "\u06F3. \u062C\u0633\u062A\u062C\u0648 \u0631\u0627 \u062B\u0628\u062A \u0648 \u0627\u0635\u0644\u0627\u062D \u06A9\u0646\u06CC\u062F", text: "\u0646\u0627\u0645 \u067E\u0627\u06CC\u06AF\u0627\u0647\u060C \u0639\u0628\u0627\u0631\u062A \u062C\u0633\u062A\u062C\u0648\u060C \u062A\u0627\u0631\u06CC\u062E\u060C \u0641\u06CC\u0644\u062A\u0631\u0647\u0627 \u0648 \u062A\u0639\u062F\u0627\u062F \u0646\u062A\u0627\u06CC\u062C \u0631\u0627 \u062F\u0631 \u06CC\u06A9 \u062F\u0641\u062A\u0631 \u062B\u0628\u062A \u06A9\u0646\u06CC\u062F. \u0627\u0628\u062A\u062F\u0627 \u0639\u0646\u0648\u0627\u0646 \u0648 \u0686\u06A9\u06CC\u062F\u0647 \u0631\u0627 \u0628\u062E\u0648\u0627\u0646\u06CC\u062F \u0648 \u062F\u0644\u06CC\u0644 \u06A9\u0646\u0627\u0631 \u06AF\u0630\u0627\u0634\u062A\u0646 \u06CC\u0627 \u0646\u06AF\u0647 \u062F\u0627\u0634\u062A\u0646 \u0647\u0631 \u0645\u0646\u0628\u0639 \u0631\u0627 \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F. \u06A9\u0645 \u0628\u0648\u062F\u0646 \u0646\u062A\u06CC\u062C\u0647 \u0647\u0645\u06CC\u0634\u0647 \u0628\u0647 \u0645\u0639\u0646\u0627\u06CC \u0646\u0628\u0648\u062F \u067E\u0698\u0648\u0647\u0634 \u0646\u06CC\u0633\u062A\u061B \u0627\u0645\u0644\u0627\u06CC \u0648\u0627\u0698\u0647\u200C\u0647\u0627\u060C \u062F\u0627\u0645\u0646\u0647 \u062C\u0633\u062A\u062C\u0648 \u0648 \u0641\u06CC\u0644\u062A\u0631\u0647\u0627\u06CC \u0645\u062D\u062F\u0648\u062F\u06A9\u0646\u0646\u062F\u0647 \u0631\u0627 \u062F\u0648\u0628\u0627\u0631\u0647 \u0628\u0631\u0631\u0633\u06CC \u06A9\u0646\u06CC\u062F." },
      { title: "\u06F4. \u0627\u0631\u062A\u0628\u0627\u0637 \u0648 \u06A9\u06CC\u0641\u06CC\u062A \u0631\u0627 \u062C\u062F\u0627\u06AF\u0627\u0646\u0647 \u0628\u0633\u0646\u062C\u06CC\u062F", text: "\u0645\u0642\u0627\u0644\u0647\u200C\u0627\u06CC \u0645\u0645\u06A9\u0646 \u0627\u0633\u062A \u06A9\u0627\u0645\u0644\u0627\u064B \u0645\u0631\u062A\u0628\u0637 \u0628\u0627\u0634\u062F \u0627\u0645\u0627 \u0631\u0648\u0634 \u0622\u0646 \u0628\u0631\u0627\u06CC \u0646\u062A\u06CC\u062C\u0647\u200C\u06AF\u06CC\u0631\u06CC \u0634\u0645\u0627 \u06A9\u0627\u0641\u06CC \u0646\u0628\u0627\u0634\u062F. \u067E\u0631\u0633\u0634\u060C \u0646\u0645\u0648\u0646\u0647\u060C \u0631\u0648\u0634 \u06AF\u0631\u062F\u0622\u0648\u0631\u06CC \u062F\u0627\u062F\u0647\u060C \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627 \u0648 \u062A\u0646\u0627\u0633\u0628 \u0646\u062A\u06CC\u062C\u0647 \u0628\u0627 \u0634\u0648\u0627\u0647\u062F \u0631\u0627 \u0628\u0631\u0631\u0633\u06CC \u06A9\u0646\u06CC\u062F. \u062C\u0627\u06CC\u06AF\u0627\u0647 \u0627\u0646\u062A\u0634\u0627\u0631 \u0648 \u062A\u0639\u062F\u0627\u062F \u0627\u0633\u062A\u0646\u0627\u062F\u0647\u0627 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u0646\u062F \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0632\u0645\u06CC\u0646\u0647\u200C\u0627\u06CC \u0628\u062F\u0647\u0646\u062F\u060C \u0627\u0645\u0627 \u062C\u0627\u06CC \u062E\u0648\u0627\u0646\u062F\u0646 \u0648 \u0627\u0631\u0632\u06CC\u0627\u0628\u06CC \u0645\u062A\u0646 \u0631\u0627 \u0646\u0645\u06CC\u200C\u06AF\u06CC\u0631\u0646\u062F." },
      { title: "\u06F5. \u0627\u0632 \u0645\u0637\u0627\u0644\u0639\u0647 \u0628\u0647 \u062C\u062F\u0648\u0644 \u0634\u0648\u0627\u0647\u062F \u0628\u0631\u0633\u06CC\u062F", text: "\u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u0646\u0628\u0639 \u0633\u062A\u0648\u0646\u200C\u0647\u0627\u06CC\u06CC \u0634\u0627\u0645\u0644 \u0647\u062F\u0641\u060C \u0631\u0648\u0634\u060C \u06CC\u0627\u0641\u062A\u0647 \u0627\u0635\u0644\u06CC\u060C \u0645\u062D\u062F\u0648\u062F\u06CC\u062A \u0648 \u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 \u067E\u0631\u0633\u0634 \u062E\u0648\u062F \u0628\u0633\u0627\u0632\u06CC\u062F. \u0627\u06CC\u0646 \u062C\u062F\u0648\u0644 \u06A9\u0645\u06A9 \u0645\u06CC\u200C\u06A9\u0646\u062F \u0647\u0646\u06AF\u0627\u0645 \u0646\u0648\u0634\u062A\u0646 \u067E\u06CC\u0634\u06CC\u0646\u0647\u060C \u067E\u0698\u0648\u0647\u0634\u200C\u0647\u0627 \u0631\u0627 \u0628\u0627 \u0647\u0645 \u0645\u0642\u0627\u06CC\u0633\u0647 \u06A9\u0646\u06CC\u062F \u0648 \u0627\u0632 \u06A9\u0646\u0627\u0631 \u0647\u0645 \u0686\u06CC\u062F\u0646 \u062E\u0644\u0627\u0635\u0647\u200C\u0647\u0627\u06CC \u062C\u062F\u0627\u06AF\u0627\u0646\u0647 \u0641\u0627\u0635\u0644\u0647 \u0628\u06AF\u06CC\u0631\u06CC\u062F. \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u06A9\u062A\u0627\u0628\u200C\u0634\u0646\u0627\u062E\u062A\u06CC \u0631\u0627 \u0647\u0645\u0627\u0646 \u0632\u0645\u0627\u0646 \u062B\u0628\u062A \u06A9\u0646\u06CC\u062F \u062A\u0627 \u0628\u0639\u062F\u0627\u064B \u062F\u0646\u0628\u0627\u0644 \u0645\u0646\u0628\u0639 \u0646\u06AF\u0631\u062F\u06CC\u062F." }
    ],
    checklist: ["\u067E\u0631\u0633\u0634 \u0648 \u062F\u0627\u0645\u0646\u0647 \u0645\u0634\u062E\u0635 \u0627\u0633\u062A.", "\u06A9\u0644\u06CC\u062F\u0648\u0627\u0698\u0647\u200C\u0647\u0627 \u0648 \u0645\u0639\u0627\u062F\u0644\u200C\u0647\u0627 \u062B\u0628\u062A \u0634\u062F\u0647\u200C\u0627\u0646\u062F.", "\u0639\u0628\u0627\u0631\u062A \u0648 \u062A\u0627\u0631\u06CC\u062E \u0647\u0631 \u062C\u0633\u062A\u062C\u0648 \u0642\u0627\u0628\u0644 \u0628\u0627\u0632\u06CC\u0627\u0628\u06CC \u0627\u0633\u062A.", "\u0645\u0646\u0627\u0628\u0639 \u0645\u0646\u062A\u062E\u0628\u060C \u062F\u0644\u06CC\u0644 \u0627\u0646\u062A\u062E\u0627\u0628 \u0648 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u06A9\u062A\u0627\u0628\u200C\u0634\u0646\u0627\u062E\u062A\u06CC \u062F\u0627\u0631\u0646\u062F."]
  },
  {
    slug: "article-outline",
    category: "\u0646\u06AF\u0627\u0631\u0634 \u0639\u0644\u0645\u06CC",
    title: "\u067E\u06CC\u0634 \u0627\u0632 \u0646\u0648\u0634\u062A\u0646 \u0645\u0642\u0627\u0644\u0647\u060C \u0633\u0627\u062E\u062A\u0627\u0631 \u0628\u0633\u0627\u0632\u06CC\u062F",
    description: "\u0627\u0632 \u067E\u06CC\u0627\u0645 \u0627\u0635\u0644\u06CC \u0645\u0642\u0627\u0644\u0647 \u062A\u0627 \u0637\u0631\u062D \u0628\u062E\u0634\u200C\u0647\u0627\u060C \u062C\u062F\u0648\u0644 \u0634\u0648\u0627\u0647\u062F \u0648 \u0628\u0627\u0632\u0628\u06CC\u0646\u06CC \u067E\u06CC\u0634\u200C\u0646\u0648\u06CC\u0633\u061B \u06CC\u06A9 \u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u0639\u0645\u0644\u06CC \u0628\u0631\u0627\u06CC \u0646\u06AF\u0627\u0631\u0634 \u0645\u0646\u0638\u0645 \u0639\u0644\u0645\u06CC.",
    takeaway: "\u0637\u0631\u062D \u0645\u0642\u0627\u0644\u0647 \u06CC\u06A9 \u0642\u0631\u0627\u0631\u062F\u0627\u062F \u062A\u063A\u06CC\u06CC\u0631\u0646\u0627\u067E\u0630\u06CC\u0631 \u0646\u06CC\u0633\u062A\u061B \u0646\u0642\u0634\u0647\u200C\u0627\u06CC \u0627\u0633\u062A \u06A9\u0647 \u0628\u0627 \u0631\u0648\u0634\u0646\u200C\u062A\u0631 \u0634\u062F\u0646 \u0634\u0648\u0627\u0647\u062F \u0627\u0635\u0644\u0627\u062D \u0645\u06CC\u200C\u0634\u0648\u062F.",
    sections: [
      { title: "\u06F1. \u067E\u06CC\u0627\u0645 \u0627\u0635\u0644\u06CC \u0631\u0627 \u062F\u0631 \u06CC\u06A9 \u062C\u0645\u0644\u0647 \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F", text: "\u0645\u0634\u062E\u0635 \u06A9\u0646\u06CC\u062F \u0645\u0642\u0627\u0644\u0647 \u0686\u0647 \u067E\u0631\u0633\u0634\u06CC \u0631\u0627 \u0628\u0631\u0631\u0633\u06CC \u0645\u06CC\u200C\u06A9\u0646\u062F \u0648 \u0686\u0647 \u0686\u06CC\u0632\u06CC \u0628\u0647 \u062F\u0627\u0646\u0633\u062A\u0647\u200C\u0647\u0627\u06CC \u0645\u0648\u062C\u0648\u062F \u0645\u06CC\u200C\u0627\u0641\u0632\u0627\u06CC\u062F. \u0627\u06AF\u0631 \u0647\u0646\u0648\u0632 \u062F\u0627\u062F\u0647\u200C\u0627\u06CC \u06AF\u0631\u062F\u0622\u0648\u0631\u06CC \u0646\u0634\u062F\u0647 \u0627\u0633\u062A\u060C \u0647\u062F\u0641 \u06CC\u0627 \u0641\u0631\u0636\u06CC\u0647 \u0631\u0627 \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F \u0648 \u0622\u0646 \u0631\u0627 \u0628\u0647\u200C\u062C\u0627\u06CC \u0646\u062A\u06CC\u062C\u0647 \u0645\u0639\u0631\u0641\u06CC \u0646\u06A9\u0646\u06CC\u062F. \u0627\u06CC\u0646 \u062C\u0645\u0644\u0647 \u0645\u0639\u06CC\u0627\u0631 \u0634\u0645\u0627 \u0628\u0631\u0627\u06CC \u062A\u0634\u062E\u06CC\u0635 \u0628\u062E\u0634\u200C\u0647\u0627\u06CC \u0636\u0631\u0648\u0631\u06CC \u0648 \u062D\u0630\u0641 \u0645\u0637\u0627\u0644\u0628 \u062D\u0627\u0634\u06CC\u0647\u200C\u0627\u06CC \u062E\u0648\u0627\u0647\u062F \u0628\u0648\u062F." },
      { title: "\u06F2. \u0642\u0627\u0644\u0628 \u0631\u0627 \u0628\u0627 \u0646\u0648\u0639 \u0645\u0642\u0627\u0644\u0647 \u0647\u0645\u0627\u0647\u0646\u06AF \u06A9\u0646\u06CC\u062F", text: "\u0645\u0642\u0627\u0644\u0647 \u067E\u0698\u0648\u0647\u0634\u06CC \u0627\u063A\u0644\u0628 \u0628\u062E\u0634\u200C\u0647\u0627\u06CC\u06CC \u0645\u0627\u0646\u0646\u062F \u0645\u0642\u062F\u0645\u0647\u060C \u0631\u0648\u0634\u060C \u06CC\u0627\u0641\u062A\u0647\u200C\u0647\u0627 \u0648 \u0628\u062D\u062B \u062F\u0627\u0631\u062F\u061B \u0627\u0645\u0627 \u0645\u0642\u0627\u0644\u0647 \u0645\u0631\u0648\u0631\u06CC\u060C \u0646\u0638\u0631\u06CC \u06CC\u0627 \u0645\u0637\u0627\u0644\u0639\u0647 \u0645\u0648\u0631\u062F\u06CC \u0645\u0645\u06A9\u0646 \u0627\u0633\u062A \u0633\u0627\u062E\u062A\u0627\u0631 \u062F\u06CC\u06AF\u0631\u06CC \u0628\u062E\u0648\u0627\u0647\u062F. \u067E\u06CC\u0634 \u0627\u0632 \u062A\u062F\u0648\u06CC\u0646 \u062C\u0632\u0626\u06CC\u0627\u062A\u060C \u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u0646\u0648\u06CC\u0633\u0646\u062F\u06AF\u0627\u0646 \u0645\u0642\u0635\u062F \u0631\u0627 \u0628\u062E\u0648\u0627\u0646\u06CC\u062F \u0648 \u0639\u0646\u0648\u0627\u0646 \u0628\u062E\u0634\u200C\u0647\u0627\u060C \u0645\u062D\u062F\u0648\u062F\u06CC\u062A \u062D\u062C\u0645\u060C \u0634\u06CC\u0648\u0647 \u0627\u0631\u0627\u0626\u0647 \u062C\u062F\u0648\u0644 \u0648 \u0627\u0644\u0632\u0627\u0645\u0627\u062A \u0686\u06A9\u06CC\u062F\u0647 \u0631\u0627 \u062B\u0628\u062A \u06A9\u0646\u06CC\u062F." },
      { title: "\u06F3. \u0632\u06CC\u0631 \u0647\u0631 \u0639\u0646\u0648\u0627\u0646\u060C \u0627\u062F\u0639\u0627 \u0648 \u0634\u0627\u0647\u062F \u0631\u0627 \u06A9\u0646\u0627\u0631 \u0647\u0645 \u0628\u06AF\u0630\u0627\u0631\u06CC\u062F", text: "\u0628\u0631\u0627\u06CC \u0647\u0631 \u0628\u062E\u0634 \u0633\u0647 \u0645\u0648\u0631\u062F \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F: \u067E\u0631\u0633\u0634\u06CC \u06A9\u0647 \u067E\u0627\u0633\u062E \u0645\u06CC\u200C\u062F\u0647\u062F\u060C \u0646\u06A9\u062A\u0647\u200C\u0627\u06CC \u06A9\u0647 \u0645\u0646\u062A\u0642\u0644 \u0645\u06CC\u200C\u06A9\u0646\u062F \u0648 \u0634\u0627\u0647\u062F\u06CC \u06A9\u0647 \u0622\u0646 \u0646\u06A9\u062A\u0647 \u0631\u0627 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0645\u06CC\u200C\u06A9\u0646\u062F. \u0628\u0631\u0627\u06CC \u0646\u0645\u0648\u0646\u0647\u060C \u062F\u0631 \u0645\u0642\u062F\u0645\u0647 \u0628\u0627\u06CC\u062F \u0627\u0647\u0645\u06CC\u062A \u0645\u0633\u0626\u0644\u0647\u060C \u0648\u0636\u0639\u06CC\u062A \u062F\u0627\u0646\u0633\u062A\u0647\u200C\u0647\u0627 \u0648 \u062E\u0644\u0623 \u0645\u0634\u062E\u0635 \u0634\u0648\u062F. \u0647\u0631 \u062C\u0627 \u0634\u0627\u0647\u062F \u0646\u062F\u0627\u0631\u06CC\u062F\u060C \u0622\u0646 \u0631\u0627 \u0628\u0647\u200C\u0639\u0646\u0648\u0627\u0646 \u06A9\u0627\u0631 \u0628\u0627\u0642\u06CC\u200C\u0645\u0627\u0646\u062F\u0647 \u0639\u0644\u0627\u0645\u062A \u0628\u0632\u0646\u06CC\u062F\u061B \u062E\u0644\u0623 \u0631\u0627 \u0628\u0627 \u062C\u0645\u0644\u0647 \u0642\u0637\u0639\u06CC \u067E\u0631 \u0646\u06A9\u0646\u06CC\u062F." },
      { title: "\u06F4. \u067E\u06CC\u0634\u200C\u0646\u0648\u06CC\u0633 \u0631\u0627 \u062F\u0631 \u062F\u0648 \u062F\u0648\u0631 \u062A\u0648\u0633\u0639\u0647 \u062F\u0647\u06CC\u062F", text: "\u062F\u0631 \u062F\u0648\u0631 \u0627\u0648\u0644 \u0631\u0648\u06CC \u06A9\u0627\u0645\u0644 \u0634\u062F\u0646 \u0645\u0646\u0637\u0642 \u0648 \u067E\u06CC\u0648\u0633\u062A\u06AF\u06CC \u0628\u062E\u0634\u200C\u0647\u0627 \u062A\u0645\u0631\u06A9\u0632 \u06A9\u0646\u06CC\u062F. \u062F\u0631 \u062F\u0648\u0631 \u062F\u0648\u0645 \u062C\u0645\u0644\u0647\u200C\u0647\u0627\u060C \u0627\u0635\u0637\u0644\u0627\u062D\u200C\u0647\u0627 \u0648 \u0627\u0631\u062C\u0627\u0639\u200C\u0647\u0627 \u0631\u0627 \u06CC\u06A9\u062F\u0633\u062A \u06A9\u0646\u06CC\u062F. \u0646\u0648\u0634\u062A\u0646 \u0628\u062E\u0634 \u0631\u0648\u0634 \u0648 \u06CC\u0627\u0641\u062A\u0647\u200C\u0647\u0627 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u062F \u0628\u0647 \u0631\u0648\u0634\u0646 \u0634\u062F\u0646 \u0628\u062D\u062B \u06A9\u0645\u06A9 \u06A9\u0646\u062F. \u0686\u06A9\u06CC\u062F\u0647 \u0631\u0627 \u067E\u0633 \u0627\u0632 \u062A\u062B\u0628\u06CC\u062A \u0645\u062A\u0646 \u0628\u0627\u0632\u0646\u0648\u06CC\u0633\u06CC \u06A9\u0646\u06CC\u062F \u062A\u0627 \u0628\u0627 \u0622\u0646\u0686\u0647 \u0648\u0627\u0642\u0639\u0627\u064B \u062F\u0631 \u0645\u0642\u0627\u0644\u0647 \u0622\u0645\u062F\u0647 \u0633\u0627\u0632\u06AF\u0627\u0631 \u0628\u0627\u0634\u062F." },
      { title: "\u06F5. \u0627\u0632 \u0645\u062A\u0646\u060C \u0637\u0631\u062D \u0645\u0639\u06A9\u0648\u0633 \u0628\u06AF\u06CC\u0631\u06CC\u062F", text: "\u067E\u0633 \u0627\u0632 \u0646\u06AF\u0627\u0631\u0634\u060C \u06A9\u0646\u0627\u0631 \u0647\u0631 \u0628\u0646\u062F \u062F\u0631 \u06CC\u06A9 \u062C\u0645\u0644\u0647 \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F \u0686\u0647 \u0646\u0642\u0634\u06CC \u062F\u0627\u0631\u062F. \u0627\u06AF\u0631 \u062F\u0648 \u0628\u0646\u062F \u0647\u0645\u0627\u0646 \u06A9\u0627\u0631 \u0631\u0627 \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u062F\u0647\u0646\u062F \u06CC\u0627 \u06CC\u06A9 \u0628\u0646\u062F \u0628\u0647 \u0647\u062F\u0641 \u0628\u062E\u0634 \u0645\u0631\u0628\u0648\u0637 \u0646\u06CC\u0633\u062A\u060C \u062C\u0627\u06CC \u0622\u0646 \u0631\u0627 \u0628\u0627\u0632\u0646\u06AF\u0631\u06CC \u06A9\u0646\u06CC\u062F. \u062F\u0631 \u067E\u0627\u06CC\u0627\u0646 \u0628\u0628\u06CC\u0646\u06CC\u062F \u0622\u06CC\u0627 \u0646\u062A\u06CC\u062C\u0647\u200C\u06AF\u06CC\u0631\u06CC \u0628\u0647 \u067E\u0631\u0633\u0634 \u0622\u063A\u0627\u0632\u06CC\u0646 \u067E\u0627\u0633\u062E \u0645\u06CC\u200C\u062F\u0647\u062F \u0648 \u0622\u06CC\u0627 \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627\u06CC \u0645\u0637\u0627\u0644\u0639\u0647 \u0628\u0627 \u0635\u0631\u0627\u062D\u062A \u0628\u06CC\u0627\u0646 \u0634\u062F\u0647\u200C\u0627\u0646\u062F." }
    ],
    checklist: ["\u067E\u06CC\u0627\u0645 \u0648 \u067E\u0631\u0633\u0634 \u0627\u0635\u0644\u06CC \u0631\u0648\u0634\u0646 \u0627\u0633\u062A.", "\u0642\u0627\u0644\u0628 \u0645\u0642\u0635\u062F \u0628\u0631\u0631\u0633\u06CC \u0634\u062F\u0647 \u0627\u0633\u062A.", "\u0647\u0631 \u0627\u062F\u0639\u0627 \u0634\u0627\u0647\u062F \u06CC\u0627 \u06CC\u0627\u062F\u062F\u0627\u0634\u062A \u067E\u06CC\u06AF\u06CC\u0631\u06CC \u062F\u0627\u0631\u062F.", "\u0686\u06A9\u06CC\u062F\u0647\u060C \u06CC\u0627\u0641\u062A\u0647\u200C\u0647\u0627 \u0648 \u0646\u062A\u06CC\u062C\u0647\u200C\u06AF\u06CC\u0631\u06CC \u0628\u0627 \u0647\u0645 \u0633\u0627\u0632\u06AF\u0627\u0631\u0646\u062F."]
  },
  {
    slug: "reference-management",
    category: "\u0645\u062F\u06CC\u0631\u06CC\u062A \u0627\u0633\u062A\u0646\u0627\u062F",
    title: "\u0645\u0646\u0627\u0628\u0639 \u0631\u0627 \u0627\u0632 \u0631\u0648\u0632 \u0627\u0648\u0644 \u0645\u0631\u062A\u0628 \u0646\u06AF\u0647 \u062F\u0627\u0631\u06CC\u062F",
    description: "\u0631\u0648\u0634 \u062B\u0628\u062A \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0645\u0646\u0627\u0628\u0639\u060C \u06CC\u0627\u062F\u062F\u0627\u0634\u062A\u200C\u0628\u0631\u062F\u0627\u0631\u06CC \u0642\u0627\u0628\u0644 \u067E\u06CC\u06AF\u06CC\u0631\u06CC \u0648 \u062A\u0637\u0628\u06CC\u0642 \u0627\u0631\u062C\u0627\u0639\u200C\u0647\u0627\u06CC \u0645\u062A\u0646 \u0628\u0627 \u0641\u0647\u0631\u0633\u062A \u0645\u0646\u0627\u0628\u0639 \u067E\u06CC\u0634 \u0627\u0632 \u0627\u0631\u0627\u0626\u0647 \u0645\u0642\u0627\u0644\u0647.",
    takeaway: "\u0647\u0631 \u06CC\u0627\u062F\u062F\u0627\u0634\u062A \u067E\u0698\u0648\u0647\u0634\u06CC \u0628\u0627\u06CC\u062F \u0634\u0645\u0627 \u0631\u0627 \u0628\u0647 \u0645\u0646\u0628\u0639 \u0648 \u0645\u062D\u0644 \u062F\u0642\u06CC\u0642 \u0634\u0648\u0627\u0647\u062F \u0628\u0631\u06AF\u0631\u062F\u0627\u0646\u062F\u061B \u062D\u0627\u0641\u0638\u0647 \u062C\u0627\u06CC \u062B\u0628\u062A \u0645\u0646\u0638\u0645 \u0631\u0627 \u0646\u0645\u06CC\u200C\u06AF\u06CC\u0631\u062F.",
    sections: [
      { title: "\u06F1. \u0628\u0631\u0627\u06CC \u0647\u0631 \u0645\u0646\u0628\u0639 \u06CC\u06A9 \u0634\u0646\u0627\u0633\u0646\u0627\u0645\u0647 \u0628\u0633\u0627\u0632\u06CC\u062F", text: "\u0646\u0627\u0645 \u0646\u0648\u06CC\u0633\u0646\u062F\u06AF\u0627\u0646\u060C \u0639\u0646\u0648\u0627\u0646 \u06A9\u0627\u0645\u0644\u060C \u0633\u0627\u0644\u060C \u0646\u0627\u0645 \u0646\u0634\u0631\u06CC\u0647 \u06CC\u0627 \u0646\u0627\u0634\u0631\u060C \u062C\u0644\u062F\u060C \u0634\u0645\u0627\u0631\u0647 \u0648 \u0635\u0641\u062D\u0647\u200C\u0647\u0627 \u0631\u0627 \u0647\u0646\u06AF\u0627\u0645 \u0645\u0637\u0627\u0644\u0639\u0647 \u062B\u0628\u062A \u06A9\u0646\u06CC\u062F. \u062F\u0631 \u0635\u0648\u0631\u062A \u0648\u062C\u0648\u062F\u060C DOI \u06CC\u0627 \u0646\u0634\u0627\u0646\u06CC \u067E\u0627\u06CC\u062F\u0627\u0631 \u0631\u0627 \u0647\u0645 \u0646\u06AF\u0647 \u062F\u0627\u0631\u06CC\u062F. \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0641\u0627\u06CC\u0644 \u062F\u0627\u0646\u0644\u0648\u062F\u0634\u062F\u0647 \u0647\u0645\u06CC\u0634\u0647 \u06A9\u0627\u0645\u0644 \u0646\u06CC\u0633\u062A\u061B \u0645\u0634\u062E\u0635\u0627\u062A \u0631\u0627 \u0628\u0627 \u0635\u0641\u062D\u0647 \u0646\u0627\u0634\u0631 \u06CC\u0627 \u062E\u0648\u062F \u0627\u062B\u0631 \u062A\u0637\u0628\u06CC\u0642 \u062F\u0647\u06CC\u062F." },
      { title: "\u06F2. \u0646\u0642\u0644\u200C\u0642\u0648\u0644\u060C \u0628\u0631\u062F\u0627\u0634\u062A \u0648 \u0627\u06CC\u062F\u0647 \u062E\u0648\u062F\u062A\u0627\u0646 \u0631\u0627 \u062A\u0641\u06A9\u06CC\u06A9 \u06A9\u0646\u06CC\u062F", text: "\u062F\u0631 \u06CC\u0627\u062F\u062F\u0627\u0634\u062A\u200C\u0647\u0627 \u0631\u0648\u0634\u0646 \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F \u06A9\u062F\u0627\u0645 \u0639\u0628\u0627\u0631\u062A \u0646\u0642\u0644\u200C\u0642\u0648\u0644 \u0645\u0633\u062A\u0642\u06CC\u0645 \u0627\u0633\u062A\u060C \u06A9\u062F\u0627\u0645 \u0628\u062E\u0634 \u0628\u0627\u0632\u06AF\u0648\u06CC\u06CC \u0634\u0645\u0627 \u0627\u0632 \u0645\u0646\u0628\u0639 \u0627\u0633\u062A \u0648 \u06A9\u062F\u0627\u0645 \u0646\u06A9\u062A\u0647 \u0627\u06CC\u062F\u0647 \u062E\u0648\u062F\u062A\u0627\u0646 \u0645\u062D\u0633\u0648\u0628 \u0645\u06CC\u200C\u0634\u0648\u062F. \u0628\u0631\u0627\u06CC \u0646\u0642\u0644\u200C\u0642\u0648\u0644 \u0645\u062D\u0644 \u062F\u0642\u06CC\u0642\u060C \u0645\u0627\u0646\u0646\u062F \u0634\u0645\u0627\u0631\u0647 \u0635\u0641\u062D\u0647\u060C \u0631\u0627 \u062B\u0628\u062A \u06A9\u0646\u06CC\u062F. \u0628\u0627\u0632\u0646\u0648\u06CC\u0633\u06CC \u062C\u0645\u0644\u0647 \u0628\u0647 \u0645\u0639\u0646\u0627\u06CC \u0628\u06CC\u200C\u0646\u06CC\u0627\u0632\u06CC \u0627\u0632 \u0627\u0631\u062C\u0627\u0639 \u0646\u06CC\u0633\u062A\u061B \u0645\u0646\u0634\u0623 \u0627\u06CC\u062F\u0647 \u0647\u0645\u0686\u0646\u0627\u0646 \u0628\u0627\u06CC\u062F \u0631\u0648\u0634\u0646 \u0628\u0627\u0634\u062F." },
      { title: "\u06F3. \u0645\u0646\u0627\u0628\u0639 \u0631\u0627 \u0628\u0647 \u067E\u0631\u0633\u0634\u200C\u0647\u0627\u06CC \u067E\u0631\u0648\u0698\u0647 \u0645\u062A\u0635\u0644 \u06A9\u0646\u06CC\u062F", text: "\u0628\u0647\u200C\u062C\u0627\u06CC \u067E\u0648\u0634\u0647\u200C\u0627\u06CC \u0628\u0627 \u0646\u0627\u0645\u200C\u0647\u0627\u06CC \u0645\u0628\u0647\u0645\u060C \u0628\u0631\u0627\u06CC \u0647\u0631 \u067E\u0631\u0648\u0698\u0647 \u062F\u0633\u062A\u0647\u200C\u0647\u0627\u06CC\u06CC \u0645\u0627\u0646\u0646\u062F \u0645\u0628\u0627\u0646\u06CC \u0646\u0638\u0631\u06CC\u060C \u0631\u0648\u0634\u060C \u0634\u0648\u0627\u0647\u062F \u0645\u0648\u0627\u0641\u0642 \u0648 \u0634\u0648\u0627\u0647\u062F \u0646\u0627\u0633\u0627\u0632\u06AF\u0627\u0631 \u0628\u0633\u0627\u0632\u06CC\u062F. \u06A9\u0646\u0627\u0631 \u0647\u0631 \u0645\u0646\u0628\u0639 \u06CC\u06A9 \u06CC\u0627\u062F\u062F\u0627\u0634\u062A \u06A9\u0648\u062A\u0627\u0647 \u062F\u0631\u0628\u0627\u0631\u0647 \u06A9\u0627\u0631\u0628\u0631\u062F \u0622\u0646 \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F. \u0646\u06AF\u0647\u062F\u0627\u0631\u06CC \u0634\u0648\u0627\u0647\u062F \u0646\u0627\u0633\u0627\u0632\u06AF\u0627\u0631 \u0628\u0647 \u0634\u0645\u0627 \u06A9\u0645\u06A9 \u0645\u06CC\u200C\u06A9\u0646\u062F \u0628\u062D\u062B\u06CC \u062F\u0642\u06CC\u0642\u200C\u062A\u0631 \u0648 \u0645\u062D\u062F\u0648\u062F\u06CC\u062A\u200C\u0647\u0627\u06CC\u06CC \u0648\u0627\u0642\u0639\u06CC\u200C\u062A\u0631 \u0627\u0631\u0627\u0626\u0647 \u062F\u0647\u06CC\u062F." },
      { title: "\u06F4. \u062A\u0637\u0628\u06CC\u0642 \u0631\u0627 \u062F\u0631 \u0647\u0631 \u062F\u0648 \u062C\u0647\u062A \u0627\u0646\u062C\u0627\u0645 \u062F\u0647\u06CC\u062F", text: "\u06CC\u06A9 \u0628\u0627\u0631 \u0627\u0632 \u0627\u0631\u062C\u0627\u0639\u200C\u0647\u0627\u06CC \u062F\u0627\u062E\u0644 \u0645\u062A\u0646 \u0628\u0647 \u0641\u0647\u0631\u0633\u062A \u0645\u0646\u0627\u0628\u0639 \u0628\u0631\u0648\u06CC\u062F \u0648 \u0628\u0627\u0631 \u062F\u06CC\u06AF\u0631 \u0627\u0632 \u0641\u0647\u0631\u0633\u062A \u0645\u0646\u0627\u0628\u0639 \u0628\u0647 \u0645\u062A\u0646 \u0628\u0631\u06AF\u0631\u062F\u06CC\u062F. \u062A\u0641\u0627\u0648\u062A \u0633\u0627\u0644\u060C \u0634\u06A9\u0644 \u0646\u0648\u0634\u062A\u0646 \u0646\u0627\u0645\u200C\u0647\u0627\u060C \u0645\u062F\u062E\u0644 \u062A\u06A9\u0631\u0627\u0631\u06CC \u0648 \u0645\u0646\u0628\u0639 \u0627\u0633\u062A\u0641\u0627\u062F\u0647\u200C\u0646\u0634\u062F\u0647 \u0631\u0627 \u0628\u0631\u0631\u0633\u06CC \u06A9\u0646\u06CC\u062F. \u0633\u067E\u0633 \u0633\u0628\u06A9 \u0627\u0631\u062C\u0627\u0639 \u0631\u0627 \u0628\u0627 \u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u0645\u0642\u0635\u062F \u0647\u0645\u0627\u0647\u0646\u06AF \u06A9\u0646\u06CC\u062F\u061B \u0642\u0627\u0644\u0628 \u0638\u0627\u0647\u0631\u06CC \u0635\u062D\u06CC\u062D \u0628\u0647\u200C\u062A\u0646\u0647\u0627\u06CC\u06CC \u0635\u062D\u062A \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0645\u0646\u0628\u0639 \u0631\u0627 \u062A\u0636\u0645\u06CC\u0646 \u0646\u0645\u06CC\u200C\u06A9\u0646\u062F." },
      { title: "\u06F5. \u067E\u06CC\u0634 \u0627\u0632 \u0627\u0631\u0633\u0627\u0644\u060C \u0627\u0635\u0644 \u0645\u0646\u0628\u0639 \u0631\u0627 \u062F\u0648\u0628\u0627\u0631\u0647 \u0628\u0628\u06CC\u0646\u06CC\u062F", text: "\u0628\u0631\u0627\u06CC \u0627\u062F\u0639\u0627\u0647\u0627\u06CC \u06A9\u0644\u06CC\u062F\u06CC \u0628\u0631\u0631\u0633\u06CC \u06A9\u0646\u06CC\u062F \u06A9\u0647 \u0645\u0646\u0628\u0639 \u0648\u0627\u0642\u0639\u0627\u064B \u0647\u0645\u0627\u0646 \u0646\u062A\u06CC\u062C\u0647 \u0631\u0627 \u06AF\u0632\u0627\u0631\u0634 \u0645\u06CC\u200C\u06A9\u0646\u062F. \u0634\u0646\u0627\u0633\u0647 \u0645\u0639\u062A\u0628\u0631 \u0641\u0642\u0637 \u0628\u0647 \u0634\u0646\u0627\u0633\u0627\u06CC\u06CC \u0627\u062B\u0631 \u06A9\u0645\u06A9 \u0645\u06CC\u200C\u06A9\u0646\u062F \u0648 \u0628\u0647 \u0645\u0639\u0646\u0627\u06CC \u062A\u0623\u06CC\u06CC\u062F \u0628\u0631\u062F\u0627\u0634\u062A \u0634\u0645\u0627 \u0646\u06CC\u0633\u062A. \u0627\u06AF\u0631 \u062F\u0633\u062A\u0631\u0633\u06CC \u0628\u0647 \u0645\u062A\u0646 \u06A9\u0627\u0645\u0644 \u0646\u062F\u0627\u0631\u06CC\u062F\u060C \u0627\u06CC\u0646 \u0645\u062D\u062F\u0648\u062F\u06CC\u062A \u0631\u0627 \u062F\u0631 \u06CC\u0627\u062F\u062F\u0627\u0634\u062A \u062E\u0648\u062F \u062B\u0628\u062A \u06A9\u0646\u06CC\u062F \u0648 \u0627\u0632 \u0646\u0633\u0628\u062A \u062F\u0627\u062F\u0646 \u062C\u0632\u0626\u06CC\u0627\u062A\u06CC \u06A9\u0647 \u0646\u062F\u06CC\u062F\u0647\u200C\u0627\u06CC\u062F \u067E\u0631\u0647\u06CC\u0632 \u06A9\u0646\u06CC\u062F." }
    ],
    checklist: ["\u0645\u0634\u062E\u0635\u0627\u062A \u0647\u0631 \u0645\u0646\u0628\u0639 \u06A9\u0627\u0645\u0644 \u0648 \u0642\u0627\u0628\u0644 \u067E\u06CC\u06AF\u06CC\u0631\u06CC \u0627\u0633\u062A.", "\u0646\u0642\u0644\u200C\u0642\u0648\u0644\u200C\u0647\u0627 \u0645\u062D\u0644 \u062F\u0642\u06CC\u0642 \u062F\u0627\u0631\u0646\u062F.", "\u0627\u0631\u062C\u0627\u0639\u200C\u0647\u0627\u06CC \u0645\u062A\u0646 \u0648 \u0641\u0647\u0631\u0633\u062A \u062F\u0631 \u0647\u0631 \u062F\u0648 \u062C\u0647\u062A \u062A\u0637\u0628\u06CC\u0642 \u062F\u0627\u062F\u0647 \u0634\u062F\u0647\u200C\u0627\u0646\u062F.", "\u0627\u062F\u0639\u0627\u0647\u0627\u06CC \u06A9\u0644\u06CC\u062F\u06CC \u0628\u0627 \u0627\u0635\u0644 \u0645\u0646\u0628\u0639 \u0628\u0631\u0631\u0633\u06CC \u0634\u062F\u0647\u200C\u0627\u0646\u062F."]
  }
];
var pageMeta = {
  "/features": { title: "\u0627\u0628\u0632\u0627\u0631\u0647\u0627\u06CC \u0646\u06AF\u0627\u0631\u0634 \u0648 \u067E\u0698\u0648\u0647\u0634 \u0639\u0644\u0645\u06CC", description: "\u0628\u0627 \u0642\u0627\u0628\u0644\u06CC\u062A\u200C\u0647\u0627\u06CC \u0686\u062A \u0622\u0631\u062A\u06CC\u06A9\u0644 \u0628\u0631\u0627\u06CC \u062A\u062F\u0648\u06CC\u0646 \u0645\u0642\u0627\u0644\u0647\u060C \u0645\u062F\u06CC\u0631\u06CC\u062A \u06A9\u062A\u0627\u0628\u062E\u0627\u0646\u0647\u060C \u062A\u0646\u0638\u06CC\u0645 \u0642\u0627\u0644\u0628 \u0645\u062C\u0644\u0647\u060C \u0628\u0631\u0631\u0633\u06CC \u0627\u0633\u062A\u0646\u0627\u062F\u0647\u0627 \u0648 \u062E\u0631\u0648\u062C\u06CC Word \u0648 PDF \u0622\u0634\u0646\u0627 \u0634\u0648\u06CC\u062F.", eyebrow: "\u0642\u0627\u0628\u0644\u06CC\u062A\u200C\u0647\u0627\u06CC \u0686\u062A \u0622\u0631\u062A\u06CC\u06A9\u0644" },
  "/resources": { title: "\u06A9\u062A\u0627\u0628\u062E\u0627\u0646\u0647 \u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u0645\u0646\u0627\u0628\u0639 \u0639\u0644\u0645\u06CC", description: "\u0645\u0633\u06CC\u0631 \u062F\u0633\u062A\u0631\u0633\u06CC \u0628\u0647 \u067E\u0627\u06CC\u06AF\u0627\u0647\u200C\u0647\u0627\u06CC \u0645\u0646\u0627\u0628\u0639 \u0641\u0627\u0631\u0633\u06CC \u0648 \u0628\u06CC\u0646\u200C\u0627\u0644\u0645\u0644\u0644\u06CC\u060C \u0647\u0645\u0631\u0627\u0647 \u0628\u0627 \u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u0627\u0646\u062A\u062E\u0627\u0628 \u0645\u0646\u0628\u0639 \u0648 \u062B\u0628\u062A \u062C\u0633\u062A\u062C\u0648\u06CC \u067E\u0698\u0648\u0647\u0634\u06CC.", eyebrow: "\u0627\u0632 \u067E\u0631\u0633\u0634 \u062A\u0627 \u0634\u0648\u0627\u0647\u062F" },
  "/blog": { title: "\u0648\u0628\u0644\u0627\u06AF \u067E\u0698\u0648\u0647\u0634 \u0648 \u0646\u06AF\u0627\u0631\u0634 \u0639\u0644\u0645\u06CC", description: "\u0631\u0627\u0647\u0646\u0645\u0627\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u062C\u0633\u062A\u062C\u0648\u06CC \u0645\u0646\u0627\u0628\u0639\u060C \u0633\u0627\u062E\u062A\u0627\u0631\u062F\u0647\u06CC \u0645\u0642\u0627\u0644\u0647 \u0648 \u0645\u062F\u06CC\u0631\u06CC\u062A \u0627\u0633\u062A\u0646\u0627\u062F\u0647\u0627 \u0628\u0631\u0627\u06CC \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u0627\u0646\u060C \u0627\u0633\u062A\u0627\u062F\u0627\u0646 \u0648 \u067E\u0698\u0648\u0647\u0634\u06AF\u0631\u0627\u0646.", eyebrow: "\u06CC\u0627\u062F \u0628\u06AF\u06CC\u0631\u06CC\u062F\u060C \u062F\u0642\u06CC\u0642\u200C\u062A\u0631 \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F" },
  "/faq": { title: "\u067E\u0631\u0633\u0634\u200C\u0647\u0627\u06CC \u067E\u0631\u062A\u06A9\u0631\u0627\u0631 \u0686\u062A \u0622\u0631\u062A\u06CC\u06A9\u0644", description: "\u067E\u0627\u0633\u062E \u0628\u0647 \u067E\u0631\u0633\u0634\u200C\u0647\u0627\u06CC \u0634\u0631\u0648\u0639 \u06A9\u0627\u0631\u060C \u0648\u0631\u0648\u062F \u0641\u0627\u06CC\u0644\u060C \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u0645\u0646\u0627\u0628\u0639\u060C \u062E\u0631\u0648\u062C\u06CC \u0645\u0642\u0627\u0644\u0647 \u0648 \u0645\u0633\u0626\u0648\u0644\u06CC\u062A \u0628\u0627\u0632\u0628\u06CC\u0646\u06CC \u0639\u0644\u0645\u06CC \u062F\u0631 \u0686\u062A \u0622\u0631\u062A\u06CC\u06A9\u0644.", eyebrow: "\u067E\u0627\u0633\u062E\u200C\u0647\u0627\u06CC\u06CC \u0628\u0631\u0627\u06CC \u0642\u062F\u0645 \u0628\u0639\u062F\u06CC" },
  "/about": { title: "\u062F\u0631\u0628\u0627\u0631\u0647 \u0686\u062A \u0622\u0631\u062A\u06CC\u06A9\u0644", description: "\u0628\u0627 \u0631\u0648\u06CC\u06A9\u0631\u062F \u0686\u062A \u0622\u0631\u062A\u06CC\u06A9\u0644 \u062F\u0631 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0627\u0632 \u067E\u0698\u0648\u0647\u0634 \u062F\u0627\u0646\u0634\u06AF\u0627\u0647\u06CC\u060C \u0646\u06AF\u0627\u0631\u0634 \u0641\u0627\u0631\u0633\u06CC \u0648 \u0633\u0627\u0632\u0645\u0627\u0646\u200C\u062F\u0647\u06CC \u0645\u0633\u06CC\u0631 \u0645\u0642\u0627\u0644\u0647\u060C \u067E\u0627\u06CC\u0627\u0646\u200C\u0646\u0627\u0645\u0647 \u0648 \u0631\u0633\u0627\u0644\u0647 \u0622\u0634\u0646\u0627 \u0634\u0648\u06CC\u062F.", eyebrow: "\u067E\u0698\u0648\u0647\u0634 \u0631\u0648\u0634\u0646\u200C\u062A\u0631\u060C \u0646\u06AF\u0627\u0631\u0634 \u0645\u0646\u0638\u0645\u200C\u062A\u0631" },
  "/contact": { title: "\u062A\u0645\u0627\u0633 \u0648 \u0628\u0627\u0632\u062E\u0648\u0631\u062F \u0686\u062A \u0622\u0631\u062A\u06CC\u06A9\u0644", description: "\u0645\u0633\u06CC\u0631 \u062B\u0628\u062A \u06AF\u0632\u0627\u0631\u0634 \u0641\u0646\u06CC \u0648 \u067E\u06CC\u0634\u0646\u0647\u0627\u062F \u0628\u0647\u0628\u0648\u062F \u0686\u062A \u0622\u0631\u062A\u06CC\u06A9\u0644\u060C \u0647\u0645\u0631\u0627\u0647 \u0628\u0627 \u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u0646\u0648\u0634\u062A\u0646 \u06CC\u06A9 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0631\u0648\u0634\u0646 \u0648 \u0642\u0627\u0628\u0644 \u067E\u06CC\u06AF\u06CC\u0631\u06CC.", eyebrow: "\u062A\u062C\u0631\u0628\u0647 \u0634\u0645\u0627\u060C \u0645\u0633\u06CC\u0631 \u0628\u0647\u0628\u0648\u062F \u0645\u0627" }
};
for (const guide of guides) pageMeta[`/blog/${guide.slug}`] = { title: guide.title, description: guide.description, eyebrow: guide.category };
var publicPaths = Object.keys(pageMeta);

// server.ts
dotenv.config({ path: ".env.local" });
dotenv.config();
var appDatabase = openAppDatabase(process.env.APP_DB_PATH || ".runtime/app.sqlite");
configureAuth(appDatabase);
var workspaces = workspaceStore(appDatabase);
var app = express();
var PORT = Number(process.env.PORT || 3e3);
var isProd = process.env.NODE_ENV === "production";
app.disable("x-powered-by");
app.use((req, res, next) => {
  if (["POST", "PUT", "DELETE"].includes(req.method) && req.headers["sec-fetch-site"] === "cross-site") {
    res.status(403).json({ error: "\u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0627\u0632 \u0633\u0627\u06CC\u062A \u062F\u06CC\u06AF\u0631 \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
    return;
  }
  res.setHeader("X-Content-Type-Options", "nosniff");
  next();
});
app.use(express.json({ limit: "26mb" }));
app.get("/api/auth/captcha", captcha);
app.post("/api/auth/register", register);
app.post("/api/auth/login", login);
app.post("/api/auth/logout", logout);
app.get("/api/auth/me", (req, res) => {
  const username = currentUser(req);
  if (!username) {
    res.status(401).json({ error: "\u0648\u0627\u0631\u062F \u0646\u0634\u062F\u0647\u200C\u0627\u06CC\u062F." });
    return;
  }
  res.json({ username });
});
app.use("/api", requireUser);
app.get("/api/workspace", (req, res) => res.json(workspaces.get(currentUser(req))));
app.put("/api/workspace", (req, res) => {
  const { state, version } = req.body ?? {};
  if (!Number.isSafeInteger(version) || version < 0 || !validWorkspace(state)) {
    res.status(400).json({ error: "\u0633\u0627\u062E\u062A\u0627\u0631 \u0641\u0636\u0627\u06CC \u06A9\u0627\u0631 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    return;
  }
  if (Buffer.byteLength(JSON.stringify(state), "utf8") > MAX_WORKSPACE_BYTES) {
    res.status(413).json({ error: "\u0641\u0636\u0627\u06CC \u06A9\u0627\u0631 \u0627\u0632 \u0633\u0642\u0641 \u06F2\u06F5 \u0645\u06AF\u0627\u0628\u0627\u06CC\u062A \u0628\u06CC\u0634\u062A\u0631 \u0627\u0633\u062A." });
    return;
  }
  const saved = workspaces.put(currentUser(req), version, state);
  if (!saved) {
    res.status(409).json({ error: "\u0646\u0633\u062E\u0647 \u062C\u062F\u06CC\u062F\u062A\u0631\u06CC \u0627\u0632 \u0641\u0636\u0627\u06CC \u06A9\u0627\u0631 \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u0630\u062E\u06CC\u0631\u0647 \u0634\u062F\u0647 \u0627\u0633\u062A." });
    return;
  }
  res.json({ version: saved.version, updatedAt: saved.updatedAt });
});
var MODEL_LIMITS = new Map(AI_MODELS.map((m) => [m.id, m]));
var requestTimes = /* @__PURE__ */ new Map();
var ledger = openQuotaLedger(process.env.QUOTA_DB_PATH || ".runtime/usage.sqlite");
setInterval(() => {
  const cutoff = Date.now() - 6e4;
  for (const [ip, times] of requestTimes) if (times.at(-1) < cutoff) requestTimes.delete(ip);
}, 6e4).unref();
app.get("/api/usage", (req, res) => {
  const username = currentUser(req);
  const day = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const adminLimits = accountLimits(username);
  const limits = effectiveLimits(adminLimits, workspaces.get(username).state?.usageSettings);
  const report = ledger.report(day, "user:" + username);
  res.setHeader("Cache-Control", "no-store");
  res.json({
    day,
    resetAt: new Date(Date.parse(day) + 864e5).toISOString(),
    adminLimits,
    limits,
    ...report,
    remainingTokens: Math.max(0, limits.dailyTokenLimit - report.tokens),
    remainingRequests: Math.max(0, limits.dailyMessageLimit - report.requests)
  });
});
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
    if (ext === ".pdf" || mimeType === "application/pdf") {
      const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const task = getDocument({ data: new Uint8Array(buffer), useSystemFonts: false });
      try {
        const document = await task.promise;
        const pages = [];
        for (let n = 1; n <= Math.min(document.numPages, 100); n++) {
          const page = await document.getPage(n);
          const content = await page.getTextContent();
          pages.push(content.items.map((item) => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join(""));
          page.cleanup();
        }
        const text = pages.join("\n\n").trim();
        if (!text) {
          res.status(422).json({ error: "PDF \u0645\u062A\u0646 \u0642\u0627\u0628\u0644 \u0627\u0633\u062A\u062E\u0631\u0627\u062C \u0646\u062F\u0627\u0631\u062F. \u0628\u0631\u0627\u06CC \u0641\u0627\u06CC\u0644 \u0627\u0633\u06A9\u0646\u200C\u0634\u062F\u0647 \u0627\u0628\u062A\u062F\u0627 OCR \u0627\u0646\u062C\u0627\u0645 \u062F\u0647\u06CC\u062F." });
          return;
        }
        if (document.numPages > 100 || text.length > 12e4) {
          res.status(413).json({ error: "PDF \u0628\u06CC\u0634 \u0627\u0632 \u06F1\u06F0\u06F0 \u0635\u0641\u062D\u0647 \u06CC\u0627 \u06F1\u06F2\u06F0 \u0647\u0632\u0627\u0631 \u0646\u0648\u06CC\u0633\u0647 \u062F\u0627\u0631\u062F. \u0628\u062E\u0634 \u0645\u0648\u0631\u062F \u0646\u06CC\u0627\u0632 \u0631\u0627 \u062C\u062F\u0627 \u06A9\u0646\u06CC\u062F." });
          return;
        }
        res.json({ name: rawName, kind: "document", extractedText: text });
        return;
      } finally {
        await task.destroy();
      }
    }
    if (ext === ".docx" || mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
      const result = await mammoth.extractRawText({ buffer });
      const text = result.value.trim().slice(0, 12e4);
      if (!text) {
        res.status(422).json({ error: "\u0641\u0627\u06CC\u0644 Word \u0645\u062A\u0646 \u0642\u0627\u0628\u0644 \u062E\u0648\u0627\u0646\u062F\u0646 \u0646\u062F\u0627\u0631\u062F." });
        return;
      }
      res.json({
        name: rawName,
        kind: "document",
        extractedText: text || "\u0645\u062A\u0646\u06CC \u0627\u0632 \u0627\u06CC\u0646 \u0641\u0627\u06CC\u0644 Word \u0627\u0633\u062A\u062E\u0631\u0627\u062C \u0646\u0634\u062F."
      });
      return;
    }
    if (ext === ".xlsx" || ext === ".xls" || ext === ".csv" || mimeType.includes("spreadsheet") || mimeType === "application/vnd.ms-excel" || mimeType === "text/csv") {
      const workbook = XLSX.read(buffer, { type: "buffer", sheetRows: 120 });
      const sheetSections = [];
      for (const sheetName of workbook.SheetNames.slice(0, 6)) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;
        if (!sheet["!ref"]) continue;
        const range = XLSX.utils.decode_range(sheet["!ref"]);
        range.e.c = Math.min(range.e.c, range.s.c + 19);
        range.e.r = Math.min(range.e.r, range.s.r + 119);
        const rows = XLSX.utils.sheet_to_json(sheet, { range, header: 1, defval: "" });
        const md = buildMarkdownTable(rows);
        if (md) {
          sheetSections.push(`### \u0628\u0631\u06AF\u0647: ${sheetName}

${md}`);
        }
      }
      const extractedText = sheetSections.join("\n\n").slice(0, 12e4);
      if (!extractedText) {
        res.status(422).json({ error: "\u0641\u0627\u06CC\u0644 \u062C\u062F\u0648\u0644 \u0642\u0627\u0628\u0644 \u062E\u0648\u0627\u0646\u062F\u0646 \u0646\u062F\u0627\u0631\u062F." });
        return;
      }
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
    res.status(422).json({ error: "\u0641\u0627\u06CC\u0644 \u0642\u0627\u0628\u0644 \u067E\u0631\u062F\u0627\u0632\u0634 \u0646\u06CC\u0633\u062A \u06CC\u0627 \u0633\u0627\u062E\u062A\u0627\u0631 \u0622\u0646 \u0622\u0633\u06CC\u0628 \u062F\u06CC\u062F\u0647 \u0627\u0633\u062A." });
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
  const username = currentUser(req);
  const client = "user:" + username;
  const now = Date.now();
  const recent = (requestTimes.get(client) || []).filter((t) => now - t < 6e4);
  if (recent.length >= 12) {
    res.status(429).json({ error: "\u062A\u0639\u062F\u0627\u062F \u062F\u0631\u062E\u0648\u0627\u0633\u062A\u200C\u0647\u0627 \u0632\u06CC\u0627\u062F \u0627\u0633\u062A. \u06CC\u06A9 \u062F\u0642\u06CC\u0642\u0647 \u062F\u06CC\u06AF\u0631 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F." });
    return;
  }
  const raw = Array.isArray(req.body?.messages) ? req.body.messages.slice(-12) : [];
  if (!raw.length) {
    res.status(400).json({ error: "\u067E\u06CC\u0627\u0645\u06CC \u0628\u0631\u0627\u06CC \u0627\u0631\u0633\u0627\u0644 \u0648\u062C\u0648\u062F \u0646\u062F\u0627\u0631\u062F." });
    return;
  }
  if (!raw.every((msg) => msg && ["user", "assistant"].includes(msg.role) && typeof msg.content === "string" && (msg.attachments === void 0 || Array.isArray(msg.attachments) && msg.attachments.length <= 8 && msg.attachments.every((a) => a && typeof a.name === "string" && typeof a.mimeType === "string" && (a.data === void 0 || typeof a.data === "string") && (a.extractedText === void 0 || typeof a.extractedText === "string"))))) {
    res.status(400).json({ error: "\u0633\u0627\u062E\u062A\u0627\u0631 \u067E\u06CC\u0627\u0645 \u06CC\u0627 \u067E\u06CC\u0648\u0633\u062A \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    return;
  }
  const last = raw[raw.length - 1];
  if (raw.some((m) => (m.attachments || []).some((a) => a.kind === "pdf"))) {
    res.status(415).json({ error: "PDF \u0631\u0627 \u0628\u0647 \u0645\u062A\u0646 \u062A\u0628\u062F\u06CC\u0644 \u0648 \u0627\u0631\u0633\u0627\u0644 \u06A9\u0646\u06CC\u062F." });
    return;
  }
  if (raw.some((m) => (m.attachments || []).some((a) => a.kind === "image" ? !a.data || !ALLOWED_IMAGE_MIMES.has(String(a.mimeType).toLowerCase()) : !["document", "spreadsheet", "note"].includes(a.kind) || !a.extractedText?.trim()))) {
    res.status(415).json({ error: "\u067E\u06CC\u0648\u0633\u062A \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC\u200C\u0646\u0634\u062F\u0647 \u06CC\u0627 \u0628\u062F\u0648\u0646 \u0645\u062A\u0646 \u0627\u0633\u062A\u061B \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0627\u0631\u0633\u0627\u0644 \u0646\u0634\u062F." });
    return;
  }
  if (last?.role !== "user" || !String(last.content || "").trim() && !last.attachments?.length) {
    res.status(400).json({ error: "\u067E\u06CC\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631 \u062E\u0627\u0644\u06CC \u0627\u0633\u062A." });
    return;
  }
  const selected = req.body?.autoModel === true ? selectModelForPrompt(String(last.content || ""), raw.flatMap((m) => m.attachments ?? [])) : { modelId: String(req.body?.model || DEFAULT_MODEL_ID) };
  const model2 = selected.modelId;
  const limits = MODEL_LIMITS.get(model2);
  if (!limits) {
    res.status(400).json({ error: "\u0645\u062F\u0644 \u0627\u0646\u062A\u062E\u0627\u0628\u200C\u0634\u062F\u0647 \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
    return;
  }
  if (raw.some((m) => (m.attachments || []).some((a) => a.kind === "image")) && !limits.vision) {
    res.status(415).json({ error: "\u0645\u062F\u0644 \u0627\u0646\u062A\u062E\u0627\u0628\u06CC \u0648\u0631\u0648\u062F\u06CC \u062A\u0635\u0648\u06CC\u0631 \u0646\u062F\u0627\u0631\u062F. Claude \u06CC\u0627 Gemini Argon \u0631\u0627 \u0627\u0646\u062A\u062E\u0627\u0628 \u06A9\u0646\u06CC\u062F." });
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
  const shortAnswer = /(?:فقط (?:یک کلمه|یک جمله)|پاسخ کوتاه|مختصر|brief answer|one sentence)/i.test(String(last.content || ""));
  const desiredOutput = shortAnswer ? Math.min(limits.outputLimit, 600) : limits.outputLimit;
  const day = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  let policy;
  try {
    policy = effectiveLimits(accountLimits(username), workspaces.get(username).state?.usageSettings, req.body?.usageSettings);
  } catch {
    res.status(503).json({ error: "\u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u0633\u0647\u0645\u06CC\u0647 \u062D\u0633\u0627\u0628 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A. \u0628\u0627 \u0645\u062F\u06CC\u0631 \u062A\u0645\u0627\u0633 \u0628\u06AF\u06CC\u0631\u06CC\u062F." });
    return;
  }
  const estimatedInput = Math.ceil(inputChars / 3.2);
  if (estimatedInput > limits.inputLimit) {
    res.status(413).json({ error: "\u0645\u062A\u0646 \u06AF\u0641\u062A\u06AF\u0648 \u0627\u0632 \u0633\u0642\u0641 \u0627\u06CC\u0646 \u0645\u062F\u0644 \u0628\u06CC\u0634\u062A\u0631 \u0627\u0633\u062A." });
    return;
  }
  const reservation = ledger.reserve(day, client, estimatedInput, desiredOutput, policy.dailyTokenLimit, policy.dailyMessageLimit, Math.max(1e3, Number(process.env.GLOBAL_DAILY_TOKEN_LIMIT) || 6e4), model2);
  if (!reservation) {
    res.status(429).json({ error: "\u0628\u0648\u062F\u062C\u0647 \u062D\u0633\u0627\u0628 \u06CC\u0627 \u0633\u0642\u0641 \u0645\u0634\u062A\u0631\u06A9 \u0633\u0631\u0648\u06CC\u0633 \u0628\u0631\u0627\u06CC \u0627\u06CC\u0646 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u06A9\u0627\u0641\u06CC \u0646\u06CC\u0633\u062A.", code: "QUOTA_EXCEEDED" });
    return;
  }
  const outputBudget = reservation.output;
  recent.push(now);
  requestTimes.set(client, recent);
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  let upstream;
  try {
    upstream = await fetch("https://api.gapgpt.ir/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(18e4)]),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: model2, messages, stream: true, stream_options: { include_usage: true }, max_tokens: outputBudget })
    });
  } catch (error) {
    reservation.uncertain();
    res.status(502).json({ error: "\u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 \u0633\u0631\u0648\u06CC\u0633 \u0645\u062F\u0644 \u0628\u0631\u0642\u0631\u0627\u0631 \u0646\u0634\u062F." });
    return;
  }
  if (!upstream.ok || !upstream.body) {
    reservation.settle(0, false);
    await upstream.body?.cancel();
    res.status(upstream.status === 429 ? 429 : 502).json({ error: `\u0633\u0631\u0648\u06CC\u0633 \u0645\u062F\u0644 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0631\u0627 \u0646\u067E\u0630\u06CC\u0631\u0641\u062A (${upstream.status}).` });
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
  let finished = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, "\n");
      const events = buffer.split("\n\n");
      buffer = events.pop() || "";
      for (const event of events) for (const line of event.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") {
          finished = true;
          continue;
        }
        const parsed = JSON.parse(data);
        if (parsed.error) throw Error();
        if (parsed.choices?.[0]?.finish_reason) finished = true;
        const delta = parsed.choices?.[0]?.delta?.content;
        if (typeof delta === "string") {
          output += delta;
          send({ type: "delta", text: delta });
        }
        if (parsed.usage) {
          const tokens = (value2) => typeof value2 === "number" && Number.isSafeInteger(value2) && value2 >= 0 ? value2 : void 0;
          usage = { inputTokens: tokens(parsed.usage.prompt_tokens), outputTokens: tokens(parsed.usage.completion_tokens) };
        }
      }
    }
    if (!finished || !output.trim()) throw Error();
    const actualInput = usage.inputTokens ?? Math.ceil(inputChars / 3.2);
    const actualOutput = usage.outputTokens ?? approxTokens(output);
    reservation.settle(actualInput + actualOutput, true, {
      inputTokens: actualInput,
      outputTokens: actualOutput,
      estimated: usage.inputTokens === void 0 || usage.outputTokens === void 0
    });
    send({ type: "done", model: model2, usage: { inputTokens: actualInput, outputTokens: actualOutput } });
  } catch {
    reservation.uncertain();
    if (!controller.signal.aborted) send({ type: "error", error: "\u062C\u0631\u06CC\u0627\u0646 \u067E\u0627\u0633\u062E \u0645\u062F\u0644 \u0642\u0637\u0639 \u0634\u062F." });
  } finally {
    res.end();
    reader.releaseLock();
  }
});
app.use("/api", (_req, res) => res.status(404).json({ error: "\u0645\u0633\u06CC\u0631 API \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." }));
app.use((error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const status = error?.status === 413 ? 413 : error?.status === 400 ? 400 : 500;
  res.status(status).json({ error: status === 413 ? "\u062D\u062C\u0645 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0628\u06CC\u0634 \u0627\u0632 \u062D\u062F \u0645\u062C\u0627\u0632 \u0627\u0633\u062A." : status === 400 ? "\u0633\u0627\u062E\u062A\u0627\u0631 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." : "\u062E\u0637\u0627\u06CC \u062F\u0627\u062E\u0644\u06CC \u0633\u0631\u0648\u0631." });
});
var publicOrigin = (req) => {
  const configured = process.env.SITE_URL;
  const url = new URL(configured || `${req.protocol}://${req.get("host")}`);
  return url.origin;
};
var xmlEscape = (value) => value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]);
app.get("/sitemap.xml", (req, res) => {
  const origin = xmlEscape(publicOrigin(req));
  res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${["/", ...publicPaths].map((route) => `<url><loc>${origin}${route}</loc></url>`).join("")}</urlset>`);
});
app.get("/robots.txt", (req, res) => {
  res.type("text/plain").send(`User-agent: *
Allow: /
Disallow: /api/
Disallow: /login
Disallow: /register
Sitemap: ${publicOrigin(req)}/sitemap.xml
`);
});
async function startServer() {
  if (!isProd) {
    const { createServer } = await import("vite");
    const vite = await createServer({ server: { middlewareMode: true }, appType: "spa" });
    app.get(publicPaths, async (req, res, next) => {
      try {
        const route = req.path.replace(/\/+$/, "");
        if (req.path !== route) {
          res.redirect(301, route + (req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : ""));
          return;
        }
        const template = await vite.transformIndexHtml(req.originalUrl, fs.readFileSync("index.html", "utf8"));
        const renderer = await vite.ssrLoadModule("/src/public/render.tsx");
        res.type("html").send(renderer.renderPublicHtml(template, route).replaceAll(renderer.ORIGIN_PLACEHOLDER, renderer.escapeHtml(publicOrigin(req))));
      } catch (error) {
        vite.ssrFixStacktrace(error);
        next(error);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.get(publicPaths, (req, res, next) => {
      const route = req.path.replace(/\/+$/, "");
      if (req.path !== route) {
        res.redirect(301, route + (req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : ""));
        return;
      }
      const file = path.join(distPath, route, "index.html");
      if (!fs.existsSync(file)) {
        next();
        return;
      }
      res.type("html").send(fs.readFileSync(file, "utf8").replaceAll("__PUBLIC_SITE_ORIGIN__", xmlEscape(publicOrigin(req))));
    });
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      const indexHtml = path.join(distPath, "index.html");
      if (fs.existsSync(indexHtml)) res.sendFile(indexHtml);
      else res.status(404).send("Build output not found.");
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
