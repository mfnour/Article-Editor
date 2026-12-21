export type CitationStyle = 'apa' | 'ieee' | 'vancouver' | 'chicago' | 'harvard';
export const CITATION_STYLE_LABELS: Record<CitationStyle,string> = { apa:'APA', ieee:'IEEE', vancouver:'Vancouver', chicago:'Chicago', harvard:'Harvard' };

type Issue = { severity: 'warning' | 'error'; message: string; hint?: string };
type Entry = { id: string; index: number; raw: string; status: 'valid' | 'warning' | 'error'; issues: Issue[] };
const year = /\b(?:13|14|19|20)\d{2}[a-z]?\b/i;
const asciiDigits = (text: string) => text.replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 1776)).replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632));
const doi = /(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)(10\.\d{4,9}\/\S+)/i;
const numbered = /^\s*(?:\[(\d+)\]|(\d+)[.)])\s*/;
const referenceHeading = /^\s*#{0,3}\s*(?:منابع|فهرست منابع|references|bibliography)\s*[:：]?\s*$/im;

function entryIssues(raw: string, style: CitationStyle): Issue[] {
  const issues: Issue[] = [];
  const body = asciiDigits(raw).replace(numbered, '').trim();
  if (body.length < 20) issues.push({severity:'error',message:'مدخل منبع بسیار کوتاه است.',hint:'نویسنده، عنوان و اطلاعات انتشار را وارد کنید.'});
  if (!year.test(body)) issues.push({severity:'warning',message:'سال انتشار شناسایی نشد.'});
  if (style === 'apa' && !/\((?:13|14|19|20)\d{2}[a-z]?\)/i.test(body)) issues.push({severity:'warning',message:'سال در پرانتز APA شناسایی نشد.'});
  if ((style === 'ieee' || style === 'vancouver') && !numbered.test(asciiDigits(raw))) issues.push({severity:'error',message:'شمارهٔ منبع درج نشده است.',hint:'ردیف را با [1] یا 1. آغاز کنید.'});
  if ((style === 'harvard' || style === 'chicago') && !/^[^.,]{2,}[,.]/.test(body)) issues.push({severity:'warning',message:'نام نویسنده در ابتدای منبع مشخص نیست.'});
  const foundDoi = doi.exec(body)?.[1];
  if (/doi|doi\.org/i.test(body) && !foundDoi) issues.push({severity:'warning',message:'قالب DOI نامعتبر به نظر می‌رسد.'});
  if (/https?:\/\//i.test(body) && !/https?:\/\/\S+\.\S+/i.test(body)) issues.push({severity:'warning',message:'نشانی اینترنتی ناقص است.'});
  return issues;
}

export function evaluateCitations(text: string, style: CitationStyle, options: {requireSectionHeading?: boolean} = {}) {
  const heading = referenceHeading.exec(text);
  const section = heading ? text.slice(heading.index + heading[0].length) : options.requireSectionHeading ? '' : text;
  const lines = section.split(/\r?\n/).map(s => s.trim());
  const rawEntries: string[] = [];
  const numeric = style === 'ieee' || style === 'vancouver';
  let afterBlank = true;
  for (const line of lines) {
    if (!line || /^[-*_]{3,}$/.test(line)) { afterBlank = true; continue; }
    if (/^#{1,6}\s/.test(line)) break;
    const startsNew = numbered.test(asciiDigits(line));
    const hasYear = year.test(asciiDigits(line));
    if (!rawEntries.length || startsNew || (!numeric && afterBlank && hasYear)) rawEntries.push(line);
    else if (!numeric && hasYear && /^[\p{L}\p{M}]/u.test(line) && /[.!؟]$/.test(rawEntries[rawEntries.length-1])) rawEntries.push(line);
    else rawEntries[rawEntries.length - 1] += ` ${line}`;
    afterBlank = false;
  }
  const entries: Entry[] = rawEntries.map((raw,i) => {
    const issues = entryIssues(raw, style);
    return {id:`ref-${i}`,index:i+1,raw,issues,status:issues.some(x=>x.severity==='error')?'error':issues.length?'warning':'valid'};
  });
  const orderingIssues: string[] = [];
  if (options.requireSectionHeading && !heading) orderingIssues.push('عنوان «منابع» یا References در متن یافت نشد.');
  if (style === 'ieee' || style === 'vancouver') {
    entries.forEach((entry,i) => {const actual = Number(numbered.exec(asciiDigits(entry.raw))?.[1] || numbered.exec(asciiDigits(entry.raw))?.[2]);if(actual && actual !== i+1) orderingIssues.push(`شمارهٔ ردیف ${i+1} باید ${i+1} باشد.`);});
  } else {
    const authors = entries.map(e => e.raw.replace(numbered,'').split(/[,.]/)[0].trim().toLocaleLowerCase());
    if (authors.length > 1 && authors.some((a,i)=>i>0 && a.localeCompare(authors[i-1],'fa')<0)) orderingIssues.push('ترتیب الفبایی نام نویسندگان را بررسی کنید.');
  }
  const body = heading ? text.slice(0,heading.index) : '';
  const cited = new Set<number>();
  if (style === 'ieee' || style === 'vancouver') {
    for (const match of asciiDigits(body).matchAll(/\[([\d ,،–-]+)\]/g)) {
      for (const part of match[1].split(/[,،]/)) {
        const range = /^\s*(\d{1,5})(?:\s*[-–]\s*(\d{1,5}))?\s*$/.exec(part);
        if (!range) continue;
        const start = Number(range[1]), end = Number(range[2] ?? start);
        if (end < start || end - start > 1000) continue;
        for (let n = start; n <= end; n++) cited.add(n);
      }
    }
  }
  const listed = new Set(entries.map((e,i)=> Number(numbered.exec(asciiDigits(e.raw))?.[1] || numbered.exec(asciiDigits(e.raw))?.[2]) || i+1));
  const missingReferences = [...cited].filter(n=>!listed.has(n)).map(String);
  const matched = new Set<number>();
  const uncertainMatches: string[] = [];
  const uncertainEntries = new Set<number>();
  if (body && ['apa','harvard','chicago'].includes(style)) {
    const normalize = (value: string) => asciiDigits(value).replaceAll('ي','ی').replaceAll('ك','ک').toLocaleLowerCase().replace(/\s+/g,' ');
    const bibliography = entries.map(e => normalize(e.raw));
    for (const match of normalize(body).matchAll(/\(([^()]{1,160})\)/gu)) for (const part of match[1].split(/[;؛]/)) {
      const date = year.exec(part)?.[0];
      const author = part.trim().match(/^[\p{L}\p{M}‌-]+/u)?.[0];
      if (!date || !author) continue;
      const candidates = bibliography.flatMap((e,i) => {
        const lead = e.replace(numbered,'').split(/[,.،]/)[0].trim();
        return (lead.startsWith(author) && e.includes(date)) ? [i] : [];
      });
      const label = `${author} ${date}`;
      if (candidates.length === 1) matched.add(candidates[0]);
      else if (candidates.length > 1) { uncertainMatches.push(label); candidates.forEach(i => uncertainEntries.add(i)); }
      else if (!missingReferences.includes(label)) missingReferences.push(label);
    }
  }
  const uncitedReferences = body.trim()
    ? entries.filter((entry,i) => numeric ? !cited.has(Number(numbered.exec(asciiDigits(entry.raw))?.[1] || numbered.exec(asciiDigits(entry.raw))?.[2]) || i+1) : !matched.has(i) && !uncertainEntries.has(i)).map(e => e.index)
    : [];
  return { entries, totalCount:entries.length, validCount:entries.filter(e=>e.status==='valid').length,
    warningCount:entries.filter(e=>e.status==='warning').length,errorCount:entries.filter(e=>e.status==='error').length,
    orderingIssues,missingReferences,uncitedReferences,uncertainMatches };
}

export function importBibliography(text: string, extension: string, style: CitationStyle): string {
  const records: Array<{author:string;title:string;year:string;source:string}> = [];
  if (extension === '.bib') {
    for (const match of text.matchAll(/@\w+\s*\{[^,]+,([\s\S]*?)\n\s*\}/g)) {
      const field = (name:string) => new RegExp(`${name}\\s*=\\s*[{"]([^}\"]+)[}"]`, 'i').exec(match[1])?.[1]?.trim() || '';
      records.push({author:field('author').replace(/\s+and\s+/gi,', '),title:field('title'),year:field('year'),source:field('journal')||field('booktitle')});
    }
  } else if (extension === '.ris') {
    for (const block of text.split(/^ER\s{2}-\s*.*$/gm)) {
      const field=(tag:string)=>[...block.matchAll(new RegExp(`^${tag}\\s{2}-\\s*(.+)$`,'gm'))].map(m=>m[1].trim());
      const title=field('TI')[0]||field('T1')[0]||'';
      if(title) records.push({author:field('AU').join(', '),title,year:field('PY')[0]||field('Y1')[0]||'',source:field('JO')[0]||field('JF')[0]||''});
    }
  } else return text;
  if (!records.length) throw Error('مدخل قابل خواندن در فایل کتابشناسی یافت نشد.');
  return '## منابع\n' + records.map((r,i) => {
    const body = style === 'apa' ? `${r.author}. (${r.year}). ${r.title}. ${r.source}.` : `${r.author}, ${r.title}, ${r.source}, ${r.year}.`;
    return style === 'ieee' || style === 'vancouver' ? `[${i+1}] ${body}` : body;
  }).join('\n');
}
