import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart2,
  Check,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Copy,
  FileSearch,
  FileText,
  Gauge,
  LayoutList,
  Quote,
  Scale,
  SpellCheck,
  Upload,
  FileCheck2,
  XCircle,
} from 'lucide-react';
import type { JournalProfile } from '../types';
import { checkJournalCompliance, formatPersianNumber } from '../utils/articleLogic';
import {
  analyzeAbstractAndKeywords,
  analyzeClaimsAndPlaceholders,
  analyzePersianOrthography,
  analyzeReadabilityAndTone,
  analyzeWordStatsAndRepetition,
  autoFixPersianOrthography,
  evaluateSubmissionChecklist,
} from '../utils/articleAnalyzers';
import { importBibliography, type CitationStyle } from '../utils/citationValidator';
import { CitationEvaluatorPanel } from './CitationEvaluatorPanel';

export type AnalysisToolId =
  | 'citations'
  | 'structure'
  | 'readability'
  | 'abstract'
  | 'stats'
  | 'claims'
  | 'orthography'
  | 'checklist';

const TOOL_TABS: Array<{
  id: AnalysisToolId;
  label: string;
  shortLabel: string;
  icon: typeof Quote;
}> = [
  { id: 'citations', label: 'ارزیاب منابع', shortLabel: 'منابع', icon: Quote },
  { id: 'structure', label: 'ساختار و انطباق', shortLabel: 'ساختار', icon: LayoutList },
  { id: 'readability', label: 'خوانایی و سبک', shortLabel: 'سبک', icon: Gauge },
  { id: 'abstract', label: 'چکیده و کلیدواژه', shortLabel: 'چکیده', icon: FileSearch },
  { id: 'stats', label: 'آمار و تکرار', shortLabel: 'آمار', icon: BarChart2 },
  { id: 'claims', label: 'ادعاها و اعداد', shortLabel: 'ادعاها', icon: Scale },
  { id: 'orthography', label: 'ویراستاری فارسی', shortLabel: 'نگارش', icon: SpellCheck },
  { id: 'checklist', label: 'چک‌لیست داوری', shortLabel: 'داوری', icon: ClipboardCheck },
];

function detectCitationStyle(citationStyleText?: string): CitationStyle {
  const s = (citationStyleText || '').toLowerCase();
  if (s.includes('ieee')) return 'ieee';
  if (s.includes('vancouver') || s.includes('ama')) return 'vancouver';
  if (s.includes('chicago')) return 'chicago';
  if (s.includes('harvard')) return 'harvard';
  return 'apa';
}

interface AnalysisToolsViewProps {
  mode: 'full' | 'compact';
  controlledText?: string;
  onApplyFixedText?: (fixed: string) => void;
  activeJournal?: JournalProfile;
  journals: JournalProfile[];
  onPullFromActiveDraft?: () => string;
  initialTool?: AnalysisToolId;
}

export function AnalysisToolsView({
  mode,
  controlledText,
  onApplyFixedText,
  activeJournal,
  journals,
  onPullFromActiveDraft,
  initialTool = 'citations',
}: AnalysisToolsViewProps) {
  const isCompact = mode === 'compact';
  const [tool, setTool] = useState<AnalysisToolId>(initialTool);
  const [internalText, setInternalText] = useState('');
  const [selectedJournalId, setSelectedJournalId] = useState<string>(
    activeJournal?.id || journals[0]?.id || '',
  );
  const [fixedNotice, setFixedNotice] = useState(false);
  const [copiedFixed, setCopiedFixed] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const text = controlledText !== undefined ? controlledText : internalText;
  const setText = (next: string) => {
    if (onApplyFixedText && controlledText !== undefined) {
      onApplyFixedText(next);
    } else {
      setInternalText(next);
    }
  };

  const targetJournal = useMemo(
    () =>
      isCompact
        ? activeJournal
        : journals.find((j) => j.id === selectedJournalId) || activeJournal || journals[0],
    [isCompact, activeJournal, journals, selectedJournalId],
  );

  const compliance = useMemo(
    () => checkJournalCompliance(text, targetJournal),
    [text, targetJournal],
  );
  const readability = useMemo(() => analyzeReadabilityAndTone(text), [text]);
  const abstractReport = useMemo(
    () => analyzeAbstractAndKeywords(text, targetJournal?.abstractWordLimit || 0),
    [text, targetJournal],
  );
  const stats = useMemo(() => analyzeWordStatsAndRepetition(text), [text]);
  const claims = useMemo(() => analyzeClaimsAndPlaceholders(text), [text]);
  const orthography = useMemo(() => analyzePersianOrthography(text), [text]);
  const checklist = useMemo(
    () => evaluateSubmissionChecklist(text, targetJournal),
    [text, targetJournal],
  );

  const handleLoadFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const content = await file.text();
    try {
      const ext = file.name.toLowerCase().match(/\.[^.]+$/)?.[0] ?? '';
      setText(importBibliography(content, ext, detectCitationStyle(targetJournal?.citationStyle)));
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'خواندن منابع ناموفق بود.');
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleApplyOrthographyFix = () => {
    const fixed = autoFixPersianOrthography(text);
    setText(fixed);
    setFixedNotice(true);
    setTimeout(() => setFixedNotice(false), 2000);
  };

  const handleCopyFixed = async () => {
    const fixed = autoFixPersianOrthography(text);
    await navigator.clipboard.writeText(fixed);
    setCopiedFixed(true);
    setTimeout(() => setCopiedFixed(false), 1800);
  };

  const hasText = text.trim().length > 0;
  const textareaDir: 'rtl' | 'ltr' =
    !hasText || /[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr';
  const autoFixableCount =
    orthography.arabicYehCount +
    orthography.arabicKafCount +
    orthography.missingZwnjMiCount +
    orthography.missingZwnjPluralCount +
    orthography.spacingIssueCount;
  const maxRepeatedCount = stats.topRepeatedWords[0]?.count || 1;
  const initialStyle = detectCitationStyle(targetJournal?.citationStyle);

  return (
    <div className={isCompact ? 'space-y-4' : 'mx-auto max-w-[1080px] px-4 py-8 sm:px-6'}>
      {!isCompact && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[22px] font-bold text-[#1A1626] dark:text-[#F4F2FA]">
            ابزارهای تحلیل و ارزیابی مقاله
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.md,.bib,.ris"
              onChange={(e) => void handleLoadFile(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DAD4E8] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#3C3552] hover:border-[#C4B5FD] dark:border-[#322C47] dark:bg-[#191625] dark:text-[#DFDBF0]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>بارگذاری فایل</span>
            </button>
            {onPullFromActiveDraft && (
              <button
                type="button"
                onClick={() => {
                  const pulled = onPullFromActiveDraft();
                  if (pulled.trim()) setText(pulled);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DAD4E8] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#3C3552] hover:border-[#C4B5FD] dark:border-[#322C47] dark:bg-[#191625] dark:text-[#DFDBF0]"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>دریافت از چت فعال</span>
              </button>
            )}
          </div>
        </div>
      )}

      {!isCompact && <p className="mb-3 text-[12px] text-[#736B88] dark:text-[#A9A2BD]">نتایج این ابزارها بررسی خودکار متن‌اند و صحت علمی منابع یا پذیرش مجله را تأیید نمی‌کنند.</p>}

      {/* Tool selector tabs */}
      <div
        role="tablist"
        aria-label="ابزارهای ارزیابی مقاله"
        className="flex flex-wrap items-center gap-1 rounded-xl bg-[#EFEBF7] p-1 dark:bg-[#1E1A2C]"
      >
        {TOOL_TABS.map((t) => {
          const Icon = t.icon;
          const active = tool === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTool(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-white text-[#4C1D95] shadow-sm dark:bg-[#2F264A] dark:text-[#EDE9FE]'
                  : 'text-[#5C5570] hover:text-[#1D192B] dark:text-[#A69FBB]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{isCompact ? t.shortLabel : t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Shared textarea in full mode */}
      {!isCompact && (
        <div className="mt-4 rounded-2xl border border-[#E5E0F0] bg-white p-4 dark:border-[#2C273F] dark:bg-[#181524]">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#736B88] dark:text-[#9D95B4]">
            <span className="tabular-nums">
              {formatPersianNumber(stats.wordCount)} واژه ·{' '}
              {formatPersianNumber(readability.sentenceCount)} جمله
            </span>
            {text.length > 0 && (
              <button
                type="button"
                onClick={() => setText('')}
                className="text-[#78708D] hover:text-rose-600 dark:hover:text-rose-400"
              >
                پاک کردن متن
              </button>
            )}
          </div>
          <textarea
            rows={7}
            dir={textareaDir}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="متن مقاله برای تحلیل و ارزیابی"
            placeholder="متن مقاله یا پیش‌نویس خود را اینجا قرار دهید تا همه ابزارها به‌صورت زنده آن را بررسی کنند..."
            className={`w-full resize-y bg-transparent text-[13.5px] leading-7 text-[#1B1728] placeholder:text-[#8E87A3] focus:outline-none dark:text-[#ECEAF5] ${
              textareaDir === 'rtl' ? 'text-right' : 'text-left'
            }`}
          />
        </div>
      )}

      {/* Tool Panel Body */}
      <div className={isCompact ? '' : 'mt-5'}>
        {tool === 'citations' && (
          <CitationEvaluatorPanel
            mode={mode}
            controlledText={text}
            onChangeText={setText}
            initialStyle={initialStyle}
            hideOuterHeader
            hideInput={!isCompact}
          />
        )}

        {tool === 'structure' && (
          <div className="space-y-4">
            {!isCompact && journals.length > 0 && (
              <div className="flex flex-wrap items-center gap-2.5">
                <label
                  htmlFor="analysis-journal-select"
                  className="text-[12.5px] font-medium text-[#4E4764] dark:text-[#CFC9E2]"
                >
                  مجله هدف:
                </label>
                <select
                  id="analysis-journal-select"
                  value={selectedJournalId}
                  onChange={(e) => setSelectedJournalId(e.target.value)}
                  className="max-w-full rounded-xl border border-[#DFD9ED] bg-white px-3 py-1.5 text-[13px] text-[#1E192D] focus:border-[#7C3AED] focus:outline-none dark:border-[#2F2A42] dark:bg-[#181524] dark:text-[#ECEAF5]"
                >
                  {journals.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.name} ({j.citationStyle})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {targetJournal ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-[#E5E0F0] bg-white px-4 py-3 dark:border-[#2C273F] dark:bg-[#181524]">
                    <div className="text-[11.5px] text-[#736B88] dark:text-[#9D95B4]">
                      حجم مقاله
                    </div>
                    <div className="mt-1 text-[18px] font-bold text-[#1A1626] tabular-nums dark:text-[#F4F2FA]">
                      {formatPersianNumber(compliance.wordCount)} /{' '}
                      {formatPersianNumber(targetJournal.wordLimit)}
                    </div>
                    <div
                      className={`mt-1 flex items-center gap-1 text-[11.5px] ${
                        compliance.isOverWordLimit
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {compliance.isOverWordLimit ? (
                        <>
                          <XCircle className="h-3.5 w-3.5" />
                          <span>بیش از سقف مجاز</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>در محدوده مجاز</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#E5E0F0] bg-white px-4 py-3 dark:border-[#2C273F] dark:bg-[#181524]">
                    <div className="text-[11.5px] text-[#736B88] dark:text-[#9D95B4]">
                      سقف چکیده
                    </div>
                    <div className="mt-1 text-[18px] font-bold text-[#1A1626] tabular-nums dark:text-[#F4F2FA]">
                      {targetJournal.abstractWordLimit > 0
                        ? `${formatPersianNumber(abstractReport.wordCount)} / ${formatPersianNumber(targetJournal.abstractWordLimit)}`
                        : formatPersianNumber(abstractReport.wordCount)}
                    </div>
                    {targetJournal.citationStyle && (
                      <div className="mt-1 text-[11.5px] text-[#6E6682] dark:text-[#A49DB8]">
                        ارجاع‌دهی: {targetJournal.citationStyle}
                      </div>
                    )}
                  </div>
                  <div className="rounded-xl border border-[#E5E0F0] bg-white px-4 py-3 dark:border-[#2C273F] dark:bg-[#181524]">
                    <div className="text-[11.5px] text-[#736B88] dark:text-[#9D95B4]">
                      پوشش بخش‌ها
                    </div>
                    <div className="mt-1 text-[18px] font-bold text-[#1A1626] tabular-nums dark:text-[#F4F2FA]">
                      {formatPersianNumber(compliance.coveredSections.length)} از{' '}
                      {formatPersianNumber(targetJournal.sections.length)}
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-[#EFEBF7] overflow-hidden rounded-2xl border border-[#E5E0F0] bg-white dark:divide-[#262236] dark:border-[#2C273F] dark:bg-[#181524]">
                  {targetJournal.sections.map((sec) => {
                    const covered = compliance.coveredSections.includes(sec);
                    return (
                      <div
                        key={sec}
                        className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]"
                      >
                        <div className="flex items-center gap-2">
                          {covered ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Circle className="h-4 w-4 text-[#A49DB8]" />
                          )}
                          <span className="font-medium text-[#1E192D] dark:text-[#ECEAF5]">
                            {sec}
                          </span>
                        </div>
                        <span
                          className={`text-[12px] ${
                            covered
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-[#847C99] dark:text-[#9D95B4]'
                          }`}
                        >
                          {covered ? 'یافت شد' : 'مفقود'}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {targetJournal.constraints && (
                  <p className="rounded-xl border border-[#E5E0F0] bg-[#FAF8FE] px-4 py-3 text-[12.5px] leading-6 text-[#4A435F] dark:border-[#2C273F] dark:bg-[#191625] dark:text-[#D1CBE3]">
                    <strong className="font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                      ضوابط {targetJournal.name}:{' '}
                    </strong>
                    {targetJournal.constraints}
                  </p>
                )}
              </div>
            ) : (
              <EmptyState message="مجله‌ای برای مقایسه انتخاب نشده است." />
            )}
          </div>
        )}

        {tool === 'readability' &&
          (!hasText ? (
            <EmptyState message="برای تحلیل خوانایی و لحن علمی، متن مقاله را وارد کنید." />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricCard
                  label="شاخص تقریبی سبک علمی"
                  value={`${formatPersianNumber(readability.academicScore)}٪`}
                  tone={
                    readability.academicScore >= 80
                      ? 'good'
                      : readability.academicScore >= 55
                        ? 'warn'
                        : 'bad'
                  }
                />
                <MetricCard
                  label="میانگین واژه در جمله"
                  value={formatPersianNumber(readability.avgWordsPerSentence)}
                />
                <MetricCard
                  label="زمان مطالعه"
                  value={`${formatPersianNumber(readability.readingTimeMinutes)} دقیقه`}
                />
                <MetricCard
                  label="جملات بلند (>۳۵ واژه)"
                  value={formatPersianNumber(readability.longSentencesCount)}
                  tone={readability.longSentencesCount > 0 ? 'warn' : 'good'}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-[#E5E0F0] bg-white p-4 dark:border-[#2C273F] dark:bg-[#181524]">
                  <h3 className="mb-2 text-[13.5px] font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                    واژگان غیررسمی و محاوره‌ای
                  </h3>
                  {readability.informalHits.length === 0 ? (
                    <p className="flex items-center gap-1.5 text-[12.5px] text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>عبارت غیررسمی یافت نشد.</span>
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-[12.5px]">
                      {readability.informalHits.map((h) => (
                        <li
                          key={h.term}
                          className="flex items-center justify-between border-b border-[#F2EEF9] pb-1.5 last:border-0 last:pb-0 dark:border-[#242034]"
                        >
                          <span className="font-medium text-amber-800 dark:text-amber-300">
                            {h.term}
                          </span>
                          <span className="text-[#78708D] tabular-nums dark:text-[#9D95B4]">
                            {formatPersianNumber(h.count)} بار · {h.samples[0]}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-2xl border border-[#E5E0F0] bg-white p-4 dark:border-[#2C273F] dark:bg-[#181524]">
                  <h3 className="mb-2 text-[13.5px] font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                    بیان محتاطانه علمی (Hedging) و پاراگراف‌ها
                  </h3>
                  <div className="space-y-2 text-[12.5px] text-[#4E4764] tabular-nums dark:text-[#CFC9E2]">
                    <p>تعداد کل پاراگراف‌ها: {formatPersianNumber(readability.paragraphCount)}</p>
                    <p>
                      میانگین واژه در هر پاراگراف:{' '}
                      {formatPersianNumber(readability.avgWordsPerParagraph)}
                    </p>
                    <p>
                      عبارت‌های احتیاط علمی (مثل «نشان می‌دهد» / suggests):{' '}
                      {formatPersianNumber(readability.hedgingHits)}
                    </p>
                  </div>
                </div>
              </div>

              {readability.longSentenceSamples.length > 0 && (
                <div className="rounded-2xl border border-[#E5E0F0] bg-white p-4 dark:border-[#2C273F] dark:bg-[#181524]">
                  <h3 className="mb-2 text-[13.5px] font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                    نمونه جملات طولانی نیازمند شکستن
                  </h3>
                  <ul className="space-y-2 text-[12.5px] leading-6 text-[#554E6A] dark:text-[#B9B2CE]">
                    {readability.longSentenceSamples.map((s, idx) => (
                      <li
                        key={idx}
                        className="rounded-lg bg-[#FAF8FE] px-3 py-2 dark:bg-[#1D192B]"
                      >
                        {s}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ))}

        {tool === 'abstract' &&
          (!hasText ? (
            <EmptyState message="برای بررسی چکیده و کلیدواژه‌ها، متن مقاله را وارد کنید." />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <MetricCard
                  label="طول چکیده"
                  value={
                    abstractReport.wordLimit > 0
                      ? `${formatPersianNumber(abstractReport.wordCount)} / ${formatPersianNumber(abstractReport.wordLimit)}`
                      : formatPersianNumber(abstractReport.wordCount)
                  }
                  tone={
                    !abstractReport.found
                      ? 'bad'
                      : abstractReport.wordLimit > 0 && abstractReport.isOverLimit
                        ? 'bad'
                        : 'good'
                  }
                />
                <MetricCard
                  label="تعداد کلیدواژه‌ها"
                  value={formatPersianNumber(abstractReport.keywordCount)}
                  tone={
                    abstractReport.keywordCount >= 3 && abstractReport.keywordCount <= 8
                      ? 'good'
                      : 'warn'
                  }
                />
                <MetricCard
                  label="ارجاع داخل چکیده"
                  value={abstractReport.hasForbiddenCitations ? 'یافت شد' : 'ندارد'}
                  tone={abstractReport.hasForbiddenCitations ? 'warn' : 'good'}
                />
              </div>

              <div className="divide-y divide-[#EFEBF7] overflow-hidden rounded-2xl border border-[#E5E0F0] bg-white dark:divide-[#262236] dark:border-[#2C273F] dark:bg-[#181524]">
                {[
                  { label: 'بیان زمینه و هدف', ok: abstractReport.hasBackground },
                  { label: 'اشاره به روش‌شناسی و داده‌ها', ok: abstractReport.hasMethods },
                  { label: 'گزارش یافته‌های کلیدی', ok: abstractReport.hasFindings },
                  { label: 'نتیجه‌گیری یا کاربرد', ok: abstractReport.hasConclusion },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between px-4 py-3 text-[13px]"
                  >
                    <span className="flex items-center gap-2 text-[#1E192D] dark:text-[#ECEAF5]">
                      {item.ok ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      )}
                      <span>{item.label}</span>
                    </span>
                    <span
                      className={`text-[12px] ${
                        item.ok
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {item.ok ? 'موجود' : 'نیازمند تکمیل'}
                    </span>
                  </div>
                ))}
              </div>

              {abstractReport.keywords.length > 0 && (
                <div className="rounded-2xl border border-[#E5E0F0] bg-white p-4 dark:border-[#2C273F] dark:bg-[#181524]">
                  <h3 className="mb-2 text-[13px] font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                    کلیدواژه‌های استخراج‌شده
                  </h3>
                  <p className="text-[13px] leading-7 text-[#4E4764] dark:text-[#CFC9E2]">
                    {abstractReport.keywords.join(' · ')}
                  </p>
                </div>
              )}
            </div>
          ))}

        {tool === 'stats' &&
          (!hasText ? (
            <EmptyState message="برای محاسبه آمار متن و تکرار واژگان، پیش‌نویس را وارد کنید." />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricCard
                  label="کل واژه‌ها"
                  value={formatPersianNumber(stats.wordCount)}
                />
                <MetricCard
                  label="نویسه (با فاصله)"
                  value={formatPersianNumber(stats.charWithSpaces)}
                />
                <MetricCard
                  label="تنوع واژگانی"
                  value={`${formatPersianNumber(stats.lexicalDiversityPct)}٪`}
                />
                <MetricCard
                  label="واژگان یکتا"
                  value={formatPersianNumber(stats.uniqueWordCount)}
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <MetricCard
                  label="سرعنوان‌ها"
                  value={formatPersianNumber(stats.headingCount)}
                />
                <MetricCard
                  label="جداول Markdown"
                  value={formatPersianNumber(stats.tableCount)}
                />
                <MetricCard
                  label="آیتم‌های فهرست"
                  value={formatPersianNumber(stats.listItemCount)}
                />
              </div>

              <div className="rounded-2xl border border-[#E5E0F0] bg-white p-4 dark:border-[#2C273F] dark:bg-[#181524]">
                <h3 className="mb-3 text-[13.5px] font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                  پرتکرارترین واژگان محتوایی
                </h3>
                {stats.topRepeatedWords.length === 0 ? (
                  <p className="text-[12.5px] text-[#736B88] dark:text-[#9D95B4]">
                    واژه محتوایی پرتکراری یافت نشد.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {stats.topRepeatedWords.map((item) => (
                      <div key={item.word} className="space-y-1">
                        <div className="flex items-center justify-between text-[12.5px]">
                          <span className="font-medium text-[#221D32] dark:text-[#ECEAF5]">
                            {item.word}
                          </span>
                          <span className="text-[#736B88] tabular-nums dark:text-[#9D95B4]">
                            {formatPersianNumber(item.count)} بار
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFEBF7] dark:bg-[#262138]">
                          <div
                            className="h-full rounded-full bg-[#6D28D9] dark:bg-[#8B5CF6]"
                            style={{
                              width: `${Math.max(8, Math.round((item.count / maxRepeatedCount) * 100))}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

        {tool === 'claims' &&
          (!hasText ? (
            <EmptyState message="برای ممیزی ادعاها، اعداد آماری و جای‌نگهدارها متن را وارد کنید." />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-[#E5E0F0] bg-white p-4 dark:border-[#2C273F] dark:bg-[#181524]">
                <h3 className="mb-2 text-[13.5px] font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                  ادعاهای مطلق نیازمند تلطیف علمی
                </h3>
                {claims.absoluteClaims.length === 0 ? (
                  <p className="flex items-center gap-1.5 text-[12.5px] text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>ادعای مطلق بدون پشتوانه یافت نشد.</span>
                  </p>
                ) : (
                  <ul className="space-y-1.5 text-[12.5px]">
                    {claims.absoluteClaims.map((c) => (
                      <li
                        key={c.term}
                        className="flex items-center justify-between border-b border-[#F2EEF9] pb-1.5 last:border-0 last:pb-0 dark:border-[#242034]"
                      >
                        <span className="font-medium text-amber-800 dark:text-amber-300">
                          {c.term}
                        </span>
                        <span className="tabular-nums text-[#78708D] dark:text-[#9D95B4]">
                          {formatPersianNumber(c.count)} بار · {c.samples[0]}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border border-[#E5E0F0] bg-white p-4 dark:border-[#2C273F] dark:bg-[#181524]">
                <h3 className="mb-2 text-[13.5px] font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                  جای‌نگهدارهای تکمیل‌نشده
                </h3>
                {claims.placeholders.length === 0 ? (
                  <p className="flex items-center gap-1.5 text-[12.5px] text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>هیچ جای‌نگهدار خالی باقی نمانده است.</span>
                  </p>
                ) : (
                  <ul className="space-y-1.5 text-[12.5px] text-rose-700 dark:text-rose-400">
                    {claims.placeholders.map((p) => (
                      <li key={p} className="flex items-center gap-1.5">
                        <XCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border border-[#E5E0F0] bg-white p-4 md:col-span-2 dark:border-[#2C273F] dark:bg-[#181524]">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                    شواهد آماری و ارجاع به شکل/جدول
                  </h3>
                  <span className="text-[12px] text-[#736B88] tabular-nums dark:text-[#9D95B4]">
                    ارجاعات شکل/جدول: {formatPersianNumber(claims.figureTableRefs)}
                  </span>
                </div>
                {claims.statisticalMentions.length === 0 ? (
                  <p className="text-[12.5px] text-[#736B88] dark:text-[#9D95B4]">
                    الگوی آماری (p-value، CI، SD، AUC یا n=) در متن شناسایی نشد.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {claims.statisticalMentions.map((s) => (
                      <div
                        key={s.pattern}
                        className="rounded-xl bg-[#FAF8FE] px-3 py-2 text-[12.5px] dark:bg-[#1D192B]"
                      >
                        <div className="text-[#736B88] dark:text-[#9D95B4]">{s.pattern}</div>
                        <div className="mt-0.5 font-bold text-[#1A1626] tabular-nums dark:text-[#F4F2FA]">
                          {formatPersianNumber(s.count)} مورد
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

        {tool === 'orthography' &&
          (!hasText ? (
            <EmptyState message="برای ویراستاری حروف عربی، نیم‌فاصله و فاصله‌گذاری فارسی متن را وارد کنید." />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5E0F0] bg-white px-4 py-3.5 dark:border-[#2C273F] dark:bg-[#181524]">
                <div className="text-[13px]">
                  <span className="font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                    مجموع خطاهای نگارشی شناسایی‌شده:{' '}
                  </span>
                  <span className="font-bold text-[#6D28D9] tabular-nums dark:text-[#C4B5FD]">
                    {formatPersianNumber(orthography.totalIssues)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyFixed}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD7EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#4E4764] hover:border-[#C4B5FD] dark:border-[#322C47] dark:bg-[#191625] dark:text-[#CFC9E2]"
                  >
                    {copiedFixed ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>کپی نسخه اصلاح‌شده</span>
                  </button>
                  <button
                    type="button"
                    disabled={autoFixableCount === 0}
                    onClick={handleApplyOrthographyFix}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#6D28D9] px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-[#5B21B6] disabled:opacity-50 dark:bg-[#7C3AED]"
                  >
                    <FileCheck2 className="h-3.5 w-3.5" />
                    <span>
                      {fixedNotice
                        ? 'اعمال شد'
                        : autoFixableCount === 0
                          ? 'مورد قابل اصلاح خودکار نیست'
                          : `اصلاح خودکار متن (${formatPersianNumber(autoFixableCount)})`}
                    </span>
                  </button>
                </div>
              </div>

              {orthography.issues.length === 0 ? (
                <div className="rounded-2xl border border-[#E5E0F0] bg-white px-5 py-8 text-center text-[13px] text-emerald-700 dark:border-[#2C273F] dark:bg-[#181524] dark:text-emerald-400">
                  <CheckCircle2 className="mx-auto mb-2 h-5 w-5" />
                  <p>نگارش فارسی متن تمیز و استاندارد است.</p>
                </div>
              ) : (
                <div className="divide-y divide-[#EFEBF7] overflow-hidden rounded-2xl border border-[#E5E0F0] bg-white dark:divide-[#262236] dark:border-[#2C273F] dark:bg-[#181524]">
                  {orthography.issues.map((issue) => (
                    <div key={issue.id} className="px-4 py-3.5">
                      <div className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="flex items-center gap-2 font-medium text-[#1A1626] dark:text-[#F4F2FA]">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                          <span>{issue.label}</span>
                        </span>
                        <span className="text-[12px] font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                          {formatPersianNumber(issue.count)} مورد
                        </span>
                      </div>
                      <p className="mt-1 text-[12px] text-[#6D6582] dark:text-[#9D95B4]">
                        {issue.suggestion}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}

        {tool === 'checklist' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#E5E0F0] bg-white p-4 dark:border-[#2C273F] dark:bg-[#181524]">
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                  تکمیل موارد قابل بررسی ({formatPersianNumber(checklist.passedCount)} از{' '}
                  {formatPersianNumber(checklist.items.length)})
                </span>
                <span className="font-bold text-[#6D28D9] tabular-nums dark:text-[#C4B5FD]">
                  {formatPersianNumber(checklist.readinessPct)}٪
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#EFEBF7] dark:bg-[#262138]">
                <div
                  className="h-full rounded-full bg-[#6D28D9] transition-all duration-300 dark:bg-[#8B5CF6]"
                  style={{ width: `${checklist.readinessPct}%` }}
                />
              </div>
            </div>

            <div className="divide-y divide-[#EFEBF7] overflow-hidden rounded-2xl border border-[#E5E0F0] bg-white dark:divide-[#262236] dark:border-[#2C273F] dark:bg-[#181524]">
              {checklist.items.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-3 px-4 py-3.5">
                  <div className="flex items-start gap-2.5">
                    {item.passed ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[#A49DB8]" />
                    )}
                    <div>
                      <div className="text-[13px] font-medium text-[#1E192D] dark:text-[#ECEAF5]">
                        {item.label}
                      </div>
                      <div className="mt-0.5 text-[12px] text-[#736B88] dark:text-[#9D95B4]">
                        {item.note}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-[11.5px] font-medium ${
                      item.passed
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {item.passed ? 'تکمیل' : 'ناقص'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  tone?: 'neutral' | 'good' | 'warn' | 'bad';
}) {
  const valueClass =
    tone === 'good'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'warn'
        ? 'text-amber-700 dark:text-amber-400'
        : tone === 'bad'
          ? 'text-rose-700 dark:text-rose-400'
          : 'text-[#1A1626] dark:text-[#F4F2FA]';

  return (
    <div className="rounded-xl border border-[#E5E0F0] bg-white px-3.5 py-2.5 dark:border-[#2C273F] dark:bg-[#181524]">
      <div className="text-[11.5px] text-[#736B88] dark:text-[#9D95B4]">{label}</div>
      <div className={`mt-0.5 text-[18px] font-bold tabular-nums ${valueClass}`}>{value}</div>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-[#E6E1F0] bg-white px-6 py-10 text-center dark:border-[#2C273F] dark:bg-[#181524]">
      <p className="text-[13.5px] text-[#6E6783] dark:text-[#A39CB7]">{message}</p>
    </div>
  );
}
