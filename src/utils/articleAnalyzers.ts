import { checkJournalCompliance } from './articleLogic';
import type { JournalProfile } from '../types';

const wordList = (text: string) => text.match(/[\p{L}\p{N}]+(?:[\u200c'-][\p{L}\p{N}]+)*/gu) || [];
const count = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].length;
const hits = (text: string, terms: string[]) => terms.map(term => { const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); const matches = [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{M}])${escaped}(?![\\p{L}\\p{M}])`, 'giu'))]; return {term, count: matches.length, samples: matches.slice(0,3).map(m => text.slice(Math.max(0,m.index-35),Math.min(text.length,m.index+term.length+35)).trim())}; }).filter(item => item.count > 0);
const sectionPattern = /^\s{0,3}#{0,3}\s*(?:چکیده|abstract)\s*[:：]?\s*$/im;
const keywordPattern = /^\s{0,3}#{0,3}\s*(?:کلید\s*واژه(?:‌?ها)?|keywords?)\s*[:：]\s*(.*)$/im;

export function analyzeReadabilityAndTone(text: string) {
  const words = wordList(text);
  const sentences = text.split(/(?<=[.!؟?])\s+|\n+/).map(s => s.trim()).filter(Boolean);
  const paragraphs = text.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  const longSentenceSamples = sentences.filter(s => wordList(s).length > 35).slice(0, 5);
  const informalHits = hits(text, ['خیلی', 'یه', 'چیز', 'می‌خوام', 'باید بگم', 'اصلاً', 'عالیه']);
  const hedgingHits = count(text, /(?<![\p{L}\p{M}])(?:احتمالاً|احتمالا|شاید|به نظر می‌رسد|نشان می‌دهد|ممکن است|suggests?|may|might)(?![\p{L}\p{M}])/giu);
  const avgWordsPerSentence = Math.round(words.length / Math.max(1, sentences.length));
  const academicScore = words.length === 0 ? 0 : Math.max(0, Math.min(100,
    85 - informalHits.reduce((sum, h) => sum + h.count * 8, 0) - longSentenceSamples.length * 5 -
    (avgWordsPerSentence < 5 ? 10 : 0)));
  return { academicScore, avgWordsPerSentence, avgWordsPerParagraph: Math.round(words.length / Math.max(1, paragraphs.length)),
    hedgingHits, informalHits, longSentenceSamples, longSentencesCount: sentences.filter(s => wordList(s).length > 35).length,
    paragraphCount: paragraphs.length, readingTimeMinutes: Math.ceil(words.length / 200), sentenceCount: sentences.length };
}

export function analyzeAbstractAndKeywords(text: string, wordLimit: number) {
  const heading = sectionPattern.exec(text);
  const after = heading ? text.slice(heading.index + heading[0].length) : '';
  const abstractLines: string[] = [];
  for (const line of after.split(/\r?\n/)) {
    if (/^\s*(?:#{1,6}\s*)?(?:کلید\s*واژه(?:‌?ها)?|keywords?)\s*[:：]/iu.test(line) || /^\s*(?:#{1,6}\s*)?(?:مقدمه|introduction|روش(?:\s*شناسی)?|methods?|منابع|references)\s*[:：]?\s*$/iu.test(line)) break;
    if (/^\s*#{1,6}\s+/.test(line)) break;
    abstractLines.push(line);
  }
  const abstract = abstractLines.join(' ').trim();
  const keywordLine = keywordPattern.exec(text)?.[1] || '';
  const keywords = keywordLine.split(/[,،؛;]/).map(s => s.trim()).filter(Boolean);
  const wordCount = wordList(abstract).length;
  return { found: wordCount > 0, hasBackground: /زمینه|هدف|مسئله|پیشینه|background|objective|aim/i.test(abstract),
    hasMethods: /روش|داده|نمونه|پژوهش|method|data|sample/i.test(abstract),
    hasFindings: /یافته|نتیجه(?:‌ها)?|مشاهده|findings?|results?/i.test(abstract),
    hasConclusion: /نتیجه‌گیری|جمع‌بندی|کاربرد|پیشنهاد|conclusion|implication/i.test(abstract),
    hasForbiddenCitations: /\[\d+(?:\s*[-,]\s*\d+)*\]|\([^)]*\b(?:19|20)\d{2}\b[^)]*\)/u.test(abstract),
    isOverLimit: wordLimit > 0 && wordCount > wordLimit, keywordCount: keywords.length, keywords, wordCount, wordLimit };
}

export function analyzeWordStatsAndRepetition(text: string) {
  const words = wordList(text).map(w => w.toLocaleLowerCase('fa-IR'));
  const stop = new Set(['و','در','به','از','که','را','با','برای','این','آن','است','شود','می','های','the','and','of','to','in','a']);
  const counts = new Map<string, number>();
  for (const word of words) if (word.length > 2 && !stop.has(word)) counts.set(word, (counts.get(word) || 0) + 1);
  const uniqueWordCount = new Set(words).size;
  return { wordCount: words.length, charWithSpaces: text.length, headingCount: count(text, /^\s{0,3}#{1,6}\s+.+$/gm),
    listItemCount: count(text, /^\s*(?:[-*•]|\d+[.)])\s+.+$/gm), tableCount: count(text, /^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)+\|?[ \t]*$/gm),
    uniqueWordCount, lexicalDiversityPct: Math.round(100 * uniqueWordCount / Math.max(1, words.length)),
    topRepeatedWords: [...counts].filter(([,n]) => n > 1).sort((a,b) => b[1]-a[1]).slice(0, 12).map(([word,count]) => ({word,count})) };
}

export function analyzeClaimsAndPlaceholders(text: string) {
  const absoluteClaims = hits(text, ['همیشه', 'هرگز', 'قطعاً', 'بدون شک', 'ثابت می‌کند', '100%', 'always', 'never', 'proves']);
  const placeholders = [...new Set(text.match(/\[(?:TODO|TBD|REF|CITATION|نیازمند منبع|منبع)\]|\b(?:TODO|TBD|FIXME)\b|\{\{[^}]+\}\}/giu) || [])];
  const statisticalMentions = hits(text, ['p <', 'p =', 'CI', 'SD', 'AUC', 'n=']).map(({term,count,samples})=>({pattern:term,count,samples}));
  const figureTableRefs = count(text, /(?:شکل|جدول|Figure|Table)\s*\p{N}+/giu);
  return { absoluteClaims, placeholders, statisticalMentions, figureTableRefs };
}

export function analyzePersianOrthography(text: string) {
  const arabicYehCount = count(text, /ي/g), arabicKafCount = count(text, /ك/g);
  const missingZwnjMiCount = count(text, /(?:^|\s)(?:می|نمی) +(?=[آ-ی])/gu);
  const missingZwnjPluralCount = count(text, /[آ-ی] +ها(ی|‌ی)?(?=\s|$|[،.;!؟])/gu);
  const spacingIssueCount = count(text, / {2,}| +[،؛:.!?؟]/gu);
  const issues = [
    {id:'yeh',label:'حرف «ي» عربی',count:arabicYehCount,suggestion:'با «ی» فارسی جایگزین کنید.'},
    {id:'kaf',label:'حرف «ك» عربی',count:arabicKafCount,suggestion:'با «ک» فارسی جایگزین کنید.'},
    {id:'mi',label:'فاصله پس از پیشوند «می/نمی»',count:missingZwnjMiCount,suggestion:'از نیم‌فاصله استفاده کنید.'},
    {id:'plural',label:'فاصله پیش از پسوند «ها»',count:missingZwnjPluralCount,suggestion:'از نیم‌فاصله استفاده کنید.'},
    {id:'spacing',label:'فاصله‌های اضافی یا قبل از نشانه‌گذاری',count:spacingIssueCount,suggestion:'فاصله‌های اضافی را حذف کنید.'},
  ].filter(issue => issue.count > 0);
  return {arabicYehCount,arabicKafCount,missingZwnjMiCount,missingZwnjPluralCount,spacingIssueCount,totalIssues:issues.reduce((n,i)=>n+i.count,0),issues};
}

export function autoFixPersianOrthography(text: string) {
  return text.replaceAll('ي','ی').replaceAll('ك','ک')
    .replace(/(^|\s)(می|نمی) +(?=[آ-ی])/gu,'$1$2‌')
    .replace(/([آ-ی]) +ها(ی|‌ی)?(?=\s|$|[،.;!؟])/gu,'$1‌ها$2')
    .replace(/ {2,}/g,' ').replace(/ +([،؛:.!?؟])/gu,'$1');
}

export function evaluateSubmissionChecklist(text: string, journal?: JournalProfile) {
  const abstract = analyzeAbstractAndKeywords(text, journal?.abstractWordLimit || 0);
  const wordCount = wordList(text).length;
  const sections = journal?.sections || [];
  const covered = checkJournalCompliance(text, journal).coveredSections;
  const items = [
    {id:'title',label:'عنوان مقاله',passed:(() => { const first = text.trim().split(/\r?\n/)[0]?.replace(/^#{1,2}\s+/,'').trim() || ''; return first.length >= 8 && first.length <= 160 && !/^(?:چکیده|abstract|مقدمه|introduction)$/i.test(first); })(),note:'عنوان روشن در ابتدای متن'},
    {id:'abstract',label:'چکیده',passed:abstract.found && !abstract.isOverLimit,note:'چکیده موجود و در محدوده مجله'},
    {id:'keywords',label:'کلیدواژه‌ها',passed:abstract.keywordCount >= 3 && abstract.keywordCount <= 8,note:'بین ۳ تا ۸ کلیدواژه'},
    {id:'references',label:'فهرست منابع',passed:/^\s*#{0,3}\s*(?:منابع|References)\s*$/im.test(text),note:'بخش منابع با عنوان مشخص'},
    {id:'length',label:'طول مقاله',passed:wordCount > 0 && (!journal?.wordLimit || wordCount <= journal.wordLimit),note:'مطابق سقف واژگان مجله'},
    ...sections.map((name,i)=>({id:`section-${i}`,label:`بخش ${name}`,passed:covered.includes(name),note:'بخش الزامی مجله'})),
  ];
  const passedCount = items.filter(item => item.passed).length;
  return {items,passedCount,readinessPct:Math.round(100*passedCount/Math.max(1,items.length))};
}
