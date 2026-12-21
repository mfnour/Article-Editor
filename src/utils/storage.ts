import type { StoredAppState } from '../types';
const KEY = 'chat-article-state-v1';
const initial: StoredAppState = { chats: [], activeChatId: null, libraries: [], journals: [], formats: [], levels: [], articleTypes: [], skills: [], usageLogs: [], usageSettings: { dailyTokenLimit: 0, dailyMessageLimit: 0 }, theme: 'light' };
export function loadAppState(): StoredAppState { try { return { ...initial, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return initial; } }
export function saveAppState(state: StoredAppState) { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full */ } }
