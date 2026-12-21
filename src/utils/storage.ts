import { restoreCatalog } from '../data/catalog';
import type { StoredAppState } from '../types';

const LEGACY_KEY = 'chat-article-state-v1';
const keyFor = (username: string) => `chat-article-state-v2:${username}`;
const initial: StoredAppState = {
  chats: [], activeChatId: null, libraries: [], journals: [], formats: [], levels: [],
  articleTypes: [], skills: [], usageLogs: [], usageSettings: { dailyTokenLimit: 0, dailyMessageLimit: 0 },
  theme: 'light'
};

let database: IDBDatabase | undefined;

async function loadLocalState(username: string): Promise<StoredAppState> {
  let saved: Partial<StoredAppState> | undefined;
  try {
    database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('chat-article', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('workspace');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const request = database.transaction('workspace').objectStore('workspace').get(keyFor(username));
    saved = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (!saved && username === 'younes') {
      const legacy = database.transaction('workspace').objectStore('workspace').get(LEGACY_KEY);
      saved = await new Promise((resolve, reject) => {
        legacy.onsuccess = () => resolve(legacy.result);
        legacy.onerror = () => reject(legacy.error);
      });
    }
  } catch { database = undefined; }
  // Existing workspaces used localStorage. Keep the original until the first durable save.
  if (!saved) {
    try { saved = JSON.parse(localStorage.getItem(keyFor(username)) || (username === 'younes' ? localStorage.getItem(LEGACY_KEY) : null) || '{}'); } catch { saved = {}; }
  }
  const state = { ...initial, ...saved };
  for (const field of ['chats','libraries','journals','formats','levels','articleTypes','skills','usageLogs'] as const) {
    if (!Array.isArray(state[field])) state[field] = [];
  }
  state.usageSettings = { ...initial.usageSettings, ...state.usageSettings };
  return state;
}

async function saveLocalState(state: StoredAppState, username: string): Promise<boolean> {
  try {
    if (!database) {
      localStorage.setItem(keyFor(username), JSON.stringify(state));
      return true;
    }
    const tx = database.transaction('workspace', 'readwrite');
    tx.objectStore('workspace').put(state, keyFor(username));
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
    localStorage.removeItem(keyFor(username));
    if (username === 'younes') localStorage.removeItem(LEGACY_KEY);
    return true;
  } catch { return false; }
}


export class StorageError extends Error {
  constructor(message: string, public status = 0) { super(message); }
}

export function downloadWorkspace(state: StoredAppState) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], {type:'application/json'}));
  const link = document.createElement('a');
  link.href = url; link.download = 'article-workspace-backup.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function responseJson(response: Response) {
  const body = await response.json();
  if (!response.ok) throw new StorageError(body.error || 'ارتباط با ذخیره‌سازی سرور ناموفق بود.', response.status);
  return body;
}

export class WorkspaceClient {
  private queue: Promise<void> = Promise.resolve();
  private version = 0;
  private conflict = false;
  constructor(readonly username: string) {}
  async load() {
    await this.queue;
    const remote = await fetch('/api/workspace', {cache:'no-store'}).then(responseJson);
    const local = await loadLocalState(this.username);
    this.version = remote.version;
    this.conflict = false;
    if (remote.state === null) {
      const state = restoreCatalog(local);
      await this.save(state);
      return {state, localBackup:null};
    }
    const localBackup = JSON.stringify(local) !== JSON.stringify(initial) &&
      JSON.stringify(local) !== JSON.stringify(remote.state) ? local : null;
    const state = restoreCatalog(remote.state as StoredAppState);
    if (state !== remote.state) await this.save(state);
    return {state, localBackup};
  }
  save(state: StoredAppState): Promise<void> {
    const operation = this.queue.then(async () => {
      if (!await saveLocalState(state, this.username)) throw new StorageError('ذخیره نسخه بازیابی در مرورگر ناموفق بود.');
      if (this.conflict) throw new StorageError('نسخه جدیدتری روی سرور وجود دارد. نسخه سرور را بارگیری کنید.',409);
      if (new Blob([JSON.stringify(state)]).size > 25 * 1024 * 1024)
        throw new StorageError('فضای کار از سقف ۲۵ مگابایت بیشتر است.',413);
      const result = await fetch('/api/workspace', {
        method:'PUT', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({state,version:this.version})
      }).then(responseJson);
      this.version = result.version;
    });
    this.queue = operation.catch(error => { if (error instanceof StorageError && error.status === 409) this.conflict = true; });
    return operation;
  }
}
