import { DEFAULT_SKILLS } from './skills';
import type { StoredAppState, JournalProfile } from '../types';

// Editable planning templates, not verified or current publisher instructions.
const sections = ['مقدمه', 'روش‌شناسی', 'نتایج', 'بحث', 'نتیجه‌گیری', 'منابع'];
const journals: JournalProfile[] = [
  ['plos-one','PLOS ONE','PLOS','چندرشته‌ای','Vancouver'],
  ['scientific-reports','Scientific Reports','Springer Nature','چندرشته‌ای','Vancouver'],
  ['nature','Nature','Springer Nature','علوم طبیعی','Vancouver'],
  ['science','Science','AAAS','علوم طبیعی','Vancouver'],
  ['lancet','The Lancet','Elsevier','پزشکی و سلامت','Vancouver'],
  ['bmj','The BMJ','BMJ','پزشکی و سلامت','Vancouver'],
  ['ieee-access','IEEE Access','IEEE','مهندسی و فناوری','IEEE'],
  ['expert-systems','Expert Systems with Applications','Elsevier','هوش مصنوعی','الگوی نویسنده–سال؛ نیازمند بررسی'],
  ['computers-education','Computers & Education','Elsevier','آموزش','APA'],
  ['frontiers-psychology','Frontiers in Psychology','Frontiers','روان‌شناسی','الگوی نویسنده–سال؛ نیازمند بررسی'],
  ['sustainability','Sustainability','MDPI','محیط زیست و توسعه','الگوی عددی؛ نیازمند بررسی'],
  ['social-research','الگوی عمومی علوم اجتماعی','','علوم اجتماعی','APA'],
].map(([key,name,publisher,discipline,citationStyle]) => ({
  id:`catalog-journal-${key}`,name,publisher,discipline,citationStyle,
  wordLimit:0,abstractWordLimit:0,sections:[...sections],
  constraints:'پروفایل اولیه و قابل ویرایش است. پیش از ارسال، ساختار، شیوه ارجاع و سقف واژگان را با راهنمای رسمی مجله و نوع مقاله تطبیق دهید. صفر یعنی سقف تعیین نشده است.',
  template:sections.map(s=>`## ${s}\n`).join('\n'),
}));
const formats = [
 ['imrad','ساختار IMRaD','مقدمه، روش‌شناسی، نتایج، بحث'],
 ['structured','چکیده ساختاریافته','هدف، روش، یافته‌ها، نتیجه‌گیری، کلیدواژه‌ها'],
 ['review','مقاله مروری','مقدمه، دامنه مرور، روش جست‌وجو، جمع‌بندی شواهد، شکاف‌ها، نتیجه‌گیری'],
 ['systematic','مرور نظام‌مند','پرسش پژوهش، معیارهای ورود، جست‌وجو، انتخاب مطالعات، ارزیابی کیفیت، سنتز'],
 ['meta','متاآنالیز','پروتکل، انتخاب مطالعات، اندازه اثر، ناهمگنی، تحلیل حساسیت، تفسیر'],
 ['case','گزارش مورد','مقدمه، شرح مورد، ارزیابی، مداخله، پیگیری، بحث، رضایت آگاهانه'],
 ['conference','مقاله کنفرانسی','چکیده، مقدمه، کارهای مرتبط، روش، ارزیابی، نتیجه‌گیری'],
 ['proposal','پروپوزال پژوهشی','بیان مسئله، پیشینه، اهداف، فرضیه‌ها، روش، اخلاق، زمان‌بندی'],
 ['qualitative','پژوهش کیفی','مسئله، رویکرد، نمونه‌گیری، گردآوری داده، تحلیل، بازاندیشی، یافته‌ها'],
].map(([key,name,structure])=>({id:`catalog-format-${key}`,name,structure,description:'الگوی عمومی قابل ویرایش؛ ضوابط اختصاصی مقصد انتشار اولویت دارد.'}));
const levels = [
 ['intro','مقدماتی','روشن و آموزشی','مفاهیم اصلی را تعریف کن و محدودیت‌ها را توضیح بده.'],
 ['undergrad','کارشناسی','علمی و قابل فهم','ادعاها را با شواهد پشتیبانی کن؛ منابع ساختگی نساز.'],
 ['masters','کارشناسی ارشد','تحلیلی و منسجم','روش و فرض‌ها را روشن کن و پژوهش‌ها را مقایسه کن.'],
 ['doctoral','دکتری','تخصصی و انتقادی','نوآوری، اعتبار روش، محدودیت‌ها و تبیین‌های جایگزین را بررسی کن.'],
 ['expert','پژوهشگر تخصصی','فشرده و دقیق','عدم قطعیت، بازتولیدپذیری و کفایت شواهد را با دقت بررسی کن.'],
].map(([key,name,toneGuideline,rigorNote])=>({id:`catalog-level-${key}`,name,toneGuideline,rigorNote}));
const articleTypes = [
 ['original','پژوهش اصیل','گزارش پژوهش و داده‌های جدید'],
 ['review','مرور روایتی','جمع‌بندی انتقادی ادبیات موضوع'],
 ['systematic','مرور نظام‌مند','پاسخ به پرسش مشخص با جست‌وجو و انتخاب شفاف'],
 ['meta','متاآنالیز','ترکیب کمی نتایج مطالعات سازگار'],
 ['case','گزارش مورد','شرح و تحلیل یک مورد با ملاحظات اخلاقی'],
 ['methods','مقاله روش‌شناختی','معرفی و ارزیابی روش پژوهش'],
 ['short','گزارش کوتاه','ارائه متمرکز یافته‌های محدود'],
 ['perspective','دیدگاه و نقد','ارائه استدلال مستند و نقد علمی'],
 ['protocol','پروتکل پژوهش','تعیین روش و تحلیل پیش از اجرا'],
 ['data','مقاله داده','توصیف داده، منشأ، کیفیت و امکان استفاده مجدد'],
].map(([key,name,purpose])=>({id:`catalog-type-${key}`,name,purpose,recommendedSections:[...sections]}));
const libraries = [{id:'catalog-library-research',name:'پروژه‌های پژوهشی',description:'کتابخانه اولیه؛ دسته‌ها و پیش‌فرض‌ها قابل ویرایش‌اند.',
 categories:['ایده و پیشینه','پیش‌نویس','بازبینی و داوری','آماده ارسال'].map((name,i)=>({id:`catalog-category-${i}`,name})),
 defaultFormatId:'catalog-format-imrad',defaultLevelId:'catalog-level-masters'}];
export const DEFAULT_CATALOG = {journals,formats,levels,articleTypes,libraries};

/** Apply once per workspace; preserve edits, chats and deliberate later deletions. */
export function restoreCatalog(state: StoredAppState): StoredAppState {
  const current = state.catalogVersion ?? 0;
  if (current >= 2) return state;
  if (current >= 1) return {...state,catalogVersion:2,skills:mergeSkills(state.skills)};
  const next = {...state,catalogVersion:1};
  for (const key of ['journals','formats','levels','articleTypes','libraries'] as const) {
    const existing = state[key] ?? [];
    const additions = DEFAULT_CATALOG[key].filter(item => !existing.some(saved => saved.id === item.id || saved.name.trim().toLocaleLowerCase() === item.name.trim().toLocaleLowerCase()));
    (next as any)[key] = [...existing,...structuredClone(additions)];
  }
  return {...next,catalogVersion:2,skills:mergeSkills(state.skills)};
}

function mergeSkills(existing: StoredAppState['skills']) {
  return [...existing,...structuredClone(DEFAULT_SKILLS.filter(item => !existing.some(saved => saved.id === item.id || saved.name === item.name)))];
}
