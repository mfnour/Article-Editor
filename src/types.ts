export type ModelTierId = string;
export type PowerTier = 'عالی' | 'خوب' | 'متوسط' | 'سبک' | 'کم';
export type AppView = 'chat' | 'libraries' | 'journals' | 'skills' | 'citations' | 'usage';
export interface AIModelConfig { id: string; apiModel: string; name: string; coreUseCase: string; intelligenceLevel: string; powerTier: PowerTier; powerRank: 1 | 2 | 3 | 4 | 5; quotaMultiplier: number; thinkingLevel?: string; inputLimit: number; outputLimit: number; vision: boolean; }
export interface ChatAttachment { id: string; name: string; mimeType: string; kind: 'image' | 'pdf' | 'document' | 'spreadsheet' | 'note'; data?: string; extractedText?: string; size?: number; previewUrl?: string; }
export interface ChatMessage { draft?: { title: string; content: string }; id: string; role: 'user' | 'assistant'; content: string; createdAt: string; attachments?: ChatAttachment[]; modelId?: string; error?: boolean; }
export interface ChatSession { id: string; title: string; modelId: string; autoModel?: boolean; messages: ChatMessage[]; createdAt: string; updatedAt: string; libraryId?: string; categoryId?: string; journalId?: string; formatId?: string; levelId?: string; articleTypeId?: string; }
export interface JournalProfile { id: string; name: string; publisher: string; discipline: string; citationStyle: string; wordLimit: number; abstractWordLimit: number; sections: string[]; constraints: string; template: string; [key: string]: any; }
export interface ArticleFormatProfile { id: string; name: string; structure: string; [key: string]: any; }
export interface AcademicLevelProfile { id: string; name: string; description?: string; [key: string]: any; }
export interface ArticleTypeProfile { id: string; name: string; purpose: string; recommendedSections: string[]; [key: string]: any; }
export interface SkillFile { id: string; name: string; filename: string; content: string; enabled: boolean; [key: string]: any; }
export interface Library { id: string; name: string; categories: Array<{id: string; name: string}>; defaultJournalId?: string; defaultFormatId?: string; defaultLevelId?: string; [key: string]: any; }
export interface UsageLogEntry { id: string; timestamp: string; chatId: string; chatTitle: string; modelId: string; inputTokens: number; outputTokens: number; quotaUnits: number; }
export interface UsageSettings { dailyTokenLimit: number; dailyMessageLimit: number; [key: string]: any; }
export interface StoredAppState { catalogVersion?: number; chats: ChatSession[]; activeChatId: string | null; libraries: Library[]; journals: JournalProfile[]; formats: ArticleFormatProfile[]; levels: AcademicLevelProfile[]; articleTypes: ArticleTypeProfile[]; skills: SkillFile[]; usageLogs: UsageLogEntry[]; usageSettings: UsageSettings; theme: 'light' | 'dark'; }

export interface ServerUsage {
  day: string;
  resetAt: string;
  adminLimits: {dailyTokenLimit: number; dailyMessageLimit: number};
  limits: {dailyTokenLimit: number; dailyMessageLimit: number};
  tokens: number;
  requests: number;
  remainingTokens: number;
  remainingRequests: number;
  models: Array<{model: string; tokens: number; requests: number}>;
  days: Array<{day: string; tokens: number; requests: number}>;
  recent: Array<{id: string; model: string; timestamp: string; tokens: number;
    inputTokens: number; outputTokens: number; status: string; estimated: number}>;
}
