import type { StoredAppState } from '../types';

const LEGACY_KEY = 'chat-article-state-v1';
const keyFor = (username: string) => `chat-article-state-v2:${username}`;
const initial: StoredAppState = {
  chats: [], activeChatId: null, libraries: [], journals: [], formats: [], levels: [],
  articleTypes: [], skills: [], usageLogs: [], usageSettings: { dailyTokenLimit: 0, dailyMessageLimit: 0 },
  theme: 'light'
};

let database: IDBDatabase | undefined;

export async function loadAppState(username: string): Promise<StoredAppState> {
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

export async function saveAppState(state: StoredAppState, username: string): Promise<boolean> {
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
