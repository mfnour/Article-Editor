import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export interface UsageDetails {
  inputTokens: number;
  outputTokens: number;
  estimated: boolean;
}
export function openQuotaLedger(file: string) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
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
  const read = db.prepare('SELECT tokens, requests FROM daily_usage WHERE day = ? AND client = ?');
  const reserve = db.prepare(`INSERT INTO daily_usage VALUES (?, ?, ?, 1)
    ON CONFLICT(day, client) DO UPDATE SET tokens = tokens + excluded.tokens, requests = requests + 1`);
  const adjust = db.prepare('UPDATE daily_usage SET tokens = max(0,tokens + ?), requests = max(0,requests + ?) WHERE day = ? AND client = ?');
  return {
    report(day: string, client: string) {
      const row = read.get(day, client);
      const models = db.prepare(`SELECT model, sum(tokens) AS tokens, count(*) AS requests
        FROM usage_requests WHERE client=? AND day=? AND status <> 'rejected' GROUP BY model ORDER BY tokens DESC`).all(client,day);
      const recent = db.prepare(`SELECT id, model, timestamp, tokens, input_tokens AS inputTokens,
        output_tokens AS outputTokens, status, estimated
        FROM usage_requests WHERE client=? ORDER BY timestamp DESC, rowid DESC LIMIT 50`).all(client);
      const days = db.prepare(`SELECT day, tokens, requests FROM daily_usage
        WHERE client=? AND day >= date(?, '-6 days') AND day <= ? ORDER BY day`).all(client,day,day);
      return {
        tokens: Number(row?.tokens ?? 0), requests: Number(row?.requests ?? 0),
        models, recent, days
      };
    },
    reserve(day: string, client: string, input: number, desired: number, cap: number,
      requestCap: number, globalCap = Number.MAX_SAFE_INTEGER, model = 'unknown') {
      db.exec('BEGIN IMMEDIATE');
      try {
        const row = read.get(day, client);
        const global = read.get(day, '*');
        const output = Math.min(desired, cap - Number(row?.tokens ?? 0) - input,
          globalCap - Number(global?.tokens ?? 0) - input);
        if (output < 1 || Number(row?.requests ?? 0) >= requestCap) {
          db.exec('COMMIT');
          return null;
        }
        const id = randomUUID();
        reserve.run(day, client, input + output);
        reserve.run(day, '*', input + output);
        db.prepare('INSERT INTO usage_requests VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)')
          .run(id, day, client, model, new Date().toISOString(), input + output, input, output, 'reserved');
        db.exec('COMMIT');
        return {
          output,
          settle(tokens: number, charged = true, details?: UsageDetails) {
            if (!Number.isSafeInteger(tokens) || tokens < 0) throw Error('Invalid token usage');
            db.exec('BEGIN IMMEDIATE');
            try {
              const request = db.prepare('SELECT status FROM usage_requests WHERE id=?').get(id);
              if (request?.status !== 'reserved') { db.exec('COMMIT'); return; }
              const total = charged ? tokens : 0;
              adjust.run(total - input - output, charged ? 0 : -1, day, client);
              adjust.run(total - input - output, charged ? 0 : -1, day, '*');
              db.prepare(`UPDATE usage_requests SET tokens=?, input_tokens=?, output_tokens=?,
                status=?, estimated=? WHERE id=?`).run(total,
                charged ? details?.inputTokens ?? total : 0, charged ? details?.outputTokens ?? 0 : 0,
                charged ? 'completed' : 'rejected', details?.estimated === false ? 0 : 1, id);
              db.exec('COMMIT');
            } catch (error) { db.exec('ROLLBACK'); throw error; }
          },
          uncertain() {
            db.prepare("UPDATE usage_requests SET status='uncertain' WHERE id=? AND status='reserved'").run(id);
          }
        };
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    close: () => db.close()
  };
}
