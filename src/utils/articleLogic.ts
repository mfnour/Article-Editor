import type { AcademicLevelProfile, ArticleFormatProfile, ArticleTypeProfile, ChatSession, JournalProfile, SkillFile, UsageLogEntry } from '../types';
export const createId = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;
export const formatPersianNumber = (n: any) => new Intl.NumberFormat('fa-IR').format(Number(n) || 0);
export const estimateTokens = (text: string) => Math.ceil(text.length / 3.2);
export const sanitizeFilename = (name: string, _extension?: string) => name.replace(/[^\w\-.آ-ی]/g, '_').slice(0, 100);
export function buildUnifiedSkillsMarkdown(skills: SkillFile[]) { return skills.filter(s => s.enabled).map(s => `## ${s.name}\n${s.content}`).join('\n\n'); }
interface WritingContext {
  journal?: JournalProfile;
  format?: ArticleFormatProfile;
  level?: AcademicLevelProfile;
  articleType?: ArticleTypeProfile;
  libraryName?: string;
  categoryName?: string;
  skills: SkillFile[];
}
export function composeSystemInstruction({ journal, format, level, articleType, libraryName, categoryName, skills }: WritingContext) {
  return [
    'تو دستیار نگارش و ویرایش مقاله هستی. پاسخ دقیق و فارسی بده. منبع یا نقل قول ساختگی نساز.',
    journal && [journal.name, journal.citationStyle, journal.sections.join('، '), journal.constraints, journal.template,
      journal.wordLimit && `سقف مقاله ${journal.wordLimit} واژه`, journal.abstractWordLimit && `سقف چکیده ${journal.abstractWordLimit} واژه`].filter(Boolean).join(' — '),
    format && [format.name, format.structure, format.description].filter(Boolean).join(' — '),
    level && [level.name, level.toneGuideline, level.rigorNote].filter(Boolean).join(' — '),
    articleType && [articleType.name, articleType.purpose, ...articleType.recommendedSections].join(' — '),
    libraryName, categoryName, buildUnifiedSkillsMarkdown(skills)
  ].filter(Boolean).join('\n');
}
const headingText = (s: string) => s.trim().replace(/^#{1,6}\s*/, '').replace(/^[\d۰-۹]+[.)]\s*/, '')
  .replace(/[:：]+$/, '').trim().replaceAll('ي','ی').replaceAll('ك','ک').toLowerCase();

export function checkJournalCompliance(text: string, journal?: JournalProfile) {
  const headings = new Set(text.split(/\r?\n/).filter(line => /^\s*(?:#{1,6}\s+|[۰-۹0-9]+[.)]\s+)/u.test(line)).map(headingText));
  const coveredSections = (journal?.sections ?? []).filter(name => headings.has(headingText(name)));
  const wordCount = (text.match(/[\p{L}\p{N}]+(?:[\u200c'-][\p{L}\p{N}]+)*/gu) ?? []).length;
  const wordLimit = journal?.wordLimit ?? 0;
  return { wordCount, charCount: text.length, wordLimit, isOverWordLimit: wordLimit > 0 && wordCount > wordLimit, coveredSections };
}
export function groupChatsByDate(chats: ChatSession[]) {
  const groups = new Map<string, ChatSession[]>();
  for (const chat of [...chats].sort((a,b) => b.updatedAt.localeCompare(a.updatedAt))) {
    const label = new Date(chat.updatedAt).toLocaleDateString('fa-IR');
    const items = groups.get(label) ?? [];
    items.push(chat);
    groups.set(label, items);
  }
  return Array.from(groups, ([label, items]) => ({label, items}));
}
export function computeUsageStats(logs: UsageLogEntry[]) { const today=new Date().toISOString().slice(0,10); const current=logs.filter(l=>l.timestamp.startsWith(today)); const byModel:Record<string,{tokens:number;messages:number}>={}; for(const l of logs){const e=byModel[l.modelId] ||= {tokens:0,messages:0};e.tokens+=l.inputTokens+l.outputTokens;e.messages++;}const last7Days=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);const dateKey=d.toISOString().slice(0,10);return {dateKey,label:new Intl.DateTimeFormat('fa-IR',{weekday:'short'}).format(d),tokens:logs.filter(l=>l.timestamp.startsWith(dateKey)).reduce((n,l)=>n+l.inputTokens+l.outputTokens,0),messages:logs.filter(l=>l.timestamp.startsWith(dateKey)).length};}); return {todayTokens:current.reduce((n,l)=>n+l.inputTokens+l.outputTokens,0),todayMessages:current.length,totalTokens:logs.reduce((n,l)=>n+l.inputTokens+l.outputTokens,0),byModel:new Proxy(byModel,{get:(target,key:string)=>target[key]||{tokens:0,messages:0}}),last7Days}; }
