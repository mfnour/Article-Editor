import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openQuotaLedger(file: string) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS daily_usage (
      day TEXT NOT NULL, client TEXT NOT NULL, tokens INTEGER NOT NULL, requests INTEGER NOT NULL,
      PRIMARY KEY(day, client)
    )
  `);
  const read = db.prepare('SELECT tokens, requests FROM daily_usage WHERE day = ? AND client = ?');
  const reserve = db.prepare(`INSERT INTO daily_usage VALUES (?, ?, ?, 1)
    ON CONFLICT(day, client) DO UPDATE SET tokens = tokens + excluded.tokens, requests = requests + 1`);
  const adjust = db.prepare('UPDATE daily_usage SET tokens = max(0,tokens + ?), requests = max(0,requests + ?) WHERE day = ? AND client = ?');
  const prune = db.prepare('DELETE FROM daily_usage WHERE day < ?');
  return {
    reserve(day: string, client: string, input: number, desired: number, cap: number, requestCap: number, globalCap = Number.MAX_SAFE_INTEGER) {
      db.exec('BEGIN IMMEDIATE');
      try {
        prune.run(day);
        const row = read.get(day, client);
        const global = read.get(day, "*");
        const output = Math.min(desired, cap - Number(row?.tokens ?? 0) - input, globalCap - Number(global?.tokens ?? 0) - input);
        if (output < 1 || Number(row?.requests ?? 0) >= requestCap) {
          db.exec('COMMIT');
          return null;
        }
        reserve.run(day, client, input + output);
        reserve.run(day, "*", input + output);
        db.exec('COMMIT');
        return { output, settle(tokens: number, charged = true) {
          adjust.run(tokens - input - output, charged ? 0 : -1, day, client);
          adjust.run(tokens - input - output, charged ? 0 : -1, day, "*");
        }};
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    close: () => db.close()
  };
}
