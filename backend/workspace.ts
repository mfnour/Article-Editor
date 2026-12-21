import type { DatabaseSync } from 'node:sqlite';
import type { StoredAppState } from '../src/types';

export const MAX_WORKSPACE_BYTES = 25 * 1024 * 1024;
const object = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const strings = (v: unknown) => Array.isArray(v) && v.every(x => typeof x === 'string');
const optionalStrings = (v: Record<string, any>, fields: string[]) => fields.every(f => v[f] === undefined || typeof v[f] === 'string');
const records = (v: unknown, fields: string[]) => Array.isArray(v) && v.every(x => object(x) &&
  typeof x.id === 'string' && fields.every(f => typeof x[f] === 'string'));
export function validWorkspace(s: unknown): s is StoredAppState {
  if (!object(s)) return false;
  return records(s.chats, ['title','modelId','createdAt','updatedAt']) && s.chats.every((c: any) =>
    optionalStrings(c,['libraryId','categoryId','journalId','formatId','levelId','articleTypeId']) &&
    records(c.messages, ['content','createdAt','role']) && c.messages.every((m: any) =>
      ['user','assistant'].includes(m.role) &&
      (m.draft === undefined || object(m.draft) && typeof m.draft.title === 'string' && typeof m.draft.content === 'string') &&
      (m.attachments === undefined || records(m.attachments,['name','mimeType','kind']) &&
        m.attachments.every((a: any) => ['image','pdf','document','spreadsheet','note'].includes(a.kind) &&
          optionalStrings(a,['data','extractedText','previewUrl']))))) &&
    records(s.libraries,['name']) && s.libraries.every((l: any) => records(l.categories,['name'])) &&
    records(s.journals,['name','publisher','discipline','citationStyle','constraints','template']) &&
    s.journals.every((j: any) => strings(j.sections) && Number.isFinite(j.wordLimit) && Number.isFinite(j.abstractWordLimit)) &&
    records(s.formats,['name','structure','description']) && records(s.levels,['name','toneGuideline','rigorNote']) &&
    records(s.articleTypes,['name','purpose']) && s.articleTypes.every((t: any) => strings(t.recommendedSections)) &&
    records(s.skills,['name','filename','content']) && s.skills.every((v: any) => typeof v.enabled === 'boolean') &&
    records(s.usageLogs,['timestamp','chatId','chatTitle','modelId']) && s.usageLogs.every((l: any) =>
      ['inputTokens','outputTokens','quotaUnits'].every(f => Number.isFinite(l[f]) && l[f] >= 0)) &&
    (s.activeChatId === null || typeof s.activeChatId === 'string') &&
    ['light','dark'].includes(s.theme) && object(s.usageSettings) &&
    ['dailyTokenLimit','dailyMessageLimit'].every(f => Number.isSafeInteger(s.usageSettings[f]) && s.usageSettings[f] >= 0);
}
export function workspaceStore(db: DatabaseSync) {
  return {
    get(username: string) {
      const row = db.prepare('SELECT * FROM workspaces WHERE username = ?').get(username);
      return row ? { state: JSON.parse(String(row.state)), version: Number(row.version), updatedAt: String(row.updated_at) } : { state: null, version: 0, updatedAt: null };
    },
    put(username: string, version: number, state: StoredAppState) {
      const updatedAt = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
      if (this.get(username).version !== version) { db.exec('COMMIT'); return null; }
      const result = db.prepare(`INSERT INTO workspaces VALUES (?, ?, 1, ?)
        ON CONFLICT(username) DO UPDATE SET state=excluded.state, version=version+1, updated_at=excluded.updated_at
        WHERE version=?`).run(username, JSON.stringify(state), updatedAt, version);
      // Creation with a nonzero version must never recreate a deleted workspace.
      const saved = result.changes ? this.get(username) : null;
      db.exec('COMMIT');
      return saved;
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    }
  };
}
