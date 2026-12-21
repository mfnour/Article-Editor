import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  CITATION_STYLE_LABELS,
  evaluateCitations,
  importBibliography,
  type CitationStyle,
} from '../utils/citationValidator';
import { formatPersianNumber } from '../utils/articleLogic';

const ALL_STYLES: CitationStyle[] = ['apa', 'ieee', 'vancouver', 'chicago', 'harvard'];

interface CitationEvaluatorPanelProps {
  mode: 'full' | 'compact';
  initialText?: string;
  controlledText?: string;
  onChangeText?: (next: string) => void;
  initialStyle?: CitationStyle;
  onPullFromActiveDraft?: () => string;
  hideOuterHeader?: boolean;
  hideInput?: boolean;
}

export function CitationEvaluatorPanel({
  mode,
  initialText = '',
  controlledText,
  onChangeText,
  initialStyle = 'apa',
  onPullFromActiveDraft,
  hideOuterHeader = false,
  hideInput = false,
}: CitationEvaluatorPanelProps) {
  const [style, setStyle] = useState<CitationStyle>(initialStyle);
  const [internalText, setInternalText] = useState<string>(initialText);
  const [copiedReport, setCopiedReport] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const text = controlledText !== undefined ? controlledText : internalText;
  const setText = (next: string) => {
    if (onChangeText) {
      onChangeText(next);
    } else {
      setInternalText(next);
    }
  };

  const report = useMemo(
    () =>
      evaluateCitations(text, style, {
        requireSectionHeading: mode === 'compact',
      }),
    [text, style, mode],
  );

  const handleLoadFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const content = await file.text();
    const extension = file.name.toLowerCase().match(/\.[^.]+$/)?.[0] || '';
    try { setText(importBibliography(content, extension, style)); }
    catch (error) { window.alert(error instanceof Error ? error.message : 'خواندن فایل کتابشناسی ناموفق بود.'); }
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleCopyReport = async () => {
    const lines = [
      `گزارش ارزیابی فرمت منابع (${CITATION_STYLE_LABELS[style]})`,
      `مجموع: ${report.totalCount} | قالب اولیه درست: ${report.validCount} | نیازمند بازبینی: ${report.warningCount} | دارای خطا: ${report.errorCount}`,
      '',
      ...report.entries.flatMap((e) => [
        `[${e.index}] (${e.status === 'valid' ? 'قالب اولیه درست' : e.status === 'warning' ? 'هشدار' : 'خطا'}) ${e.raw}`,
        ...e.issues.map((iss) => `  - ${iss.message}${iss.hint ? ` (${iss.hint})` : ''}`),
      ]),
    ];
    if (report.orderingIssues.length > 0) {
      lines.push('', 'ایرادات ترتیب:', ...report.orderingIssues.map((o) => `- ${o}`));
    }
    if (report.uncertainMatches.length > 0) lines.push('', `تطبیق‌های مبهم: ${report.uncertainMatches.join('، ')}`);
    if (report.missingReferences.length > 0) {
      lines.push('', `ارجاعات درون‌متنی بدون مدخل: ${report.missingReferences.join('، ')}`);
    }
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 1800);
  };

  const isCompact = mode === 'compact';

  return (
    <div
      className={
        isCompact || hideOuterHeader
          ? 'space-y-4'
          : 'mx-auto max-w-[1040px] px-4 py-8 sm:px-6'
      }
    >
      {!isCompact && !hideOuterHeader && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[22px] font-bold text-[#1A1626] dark:text-[#F4F2FA]">
            ارزیاب فرمت منابع (APA / IEEE / Vancouver / Chicago / Harvard)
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

      <p className="mb-3 text-[12px] text-[#736B88] dark:text-[#A9A2BD]">بررسی شکل منابع مقدماتی است؛ وجود واقعی منبع، صحت DOI و انطباق کامل با شیوه‌نامه مجله باید جداگانه بررسی شود.</p>

      {/* Style Switcher + Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="انتخاب استاندارد ارجاع‌دهی"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-[#EFEBF7] p-1 dark:bg-[#1E1A2C]"
        >
          {ALL_STYLES.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={style === s}
              onClick={() => setStyle(s)}
              className={`rounded-lg px-3 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
                style === s
                  ? 'bg-white text-[#4C1D95] shadow-sm dark:bg-[#2F264A] dark:text-[#EDE9FE]'
                  : 'text-[#5C5570] hover:text-[#1D192B] dark:text-[#A69FBB]'
              }`}
            >
              {CITATION_STYLE_LABELS[s]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          {report.totalCount > 0 && (
            <button
              type="button"
              onClick={handleCopyReport}
              className="inline-flex items-center gap-1 rounded-lg border border-[#DDD7EB] bg-white px-2.5 py-1.5 font-medium text-[#4E4764] hover:border-[#C4B5FD] dark:border-[#322C47] dark:bg-[#191625] dark:text-[#CFC9E2]"
            >
              {copiedReport ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>کپی گزارش</span>
            </button>
          )}
        </div>
      </div>

      {/* Input textarea (full standalone mode) */}
      {!isCompact && !hideInput && (
        <div className="mt-4 rounded-2xl border border-[#E5E0F0] bg-white p-4 dark:border-[#2C273F] dark:bg-[#181524]">
          <textarea
            rows={7}
            dir={!text.trim() || /[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="متن مقاله یا فهرست منابع برای اعتبارسنجی"
            placeholder="متن کامل مقاله (شامل بخش «منابع» یا «References») یا صرفاً فهرست منابع را اینجا قرار دهید..."
            className={`w-full resize-y bg-transparent text-[13.5px] leading-7 text-[#1B1728] placeholder:text-[#8E87A3] focus:outline-none dark:text-[#ECEAF5] ${
              !text.trim() || /[\u0600-\u06FF]/.test(text) ? 'text-right' : 'text-left'
            }`}
          />
        </div>
      )}

      {/* Summary Metrics Strip */}
      {report.totalCount === 0 ? (
        <div className="rounded-2xl border border-[#E6E1F0] bg-white px-6 py-10 text-center dark:border-[#2C273F] dark:bg-[#181524]">
          <p className="text-[13.5px] text-[#6E6783] dark:text-[#A39CB7]">
            {isCompact
              ? 'بخش «منابع» یا «References» در این پیش‌نویس یافت نشد. پس از افزودن بخش منابع، اعتبارسنجی به‌صورت خودکار انجام می‌شود.'
              : 'هنوز منبعی برای بررسی یافت نشد. فهرست منابع یا متن دارای بخش «منابع» را وارد کنید.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#E5E0F0] bg-white px-3.5 py-2.5 dark:border-[#2C273F] dark:bg-[#181524]">
              <div className="text-[11.5px] text-[#736B88] dark:text-[#9D95B4]">کل منابع</div>
              <div className="mt-0.5 text-[20px] font-bold text-[#1A1626] tabular-nums dark:text-[#F4F2FA]">
                {formatPersianNumber(report.totalCount)}
              </div>
            </div>
            <div className="rounded-xl border border-[#E5E0F0] bg-white px-3.5 py-2.5 dark:border-[#2C273F] dark:bg-[#181524]">
              <div className="flex items-center gap-1 text-[11.5px] text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>قالب اولیه درست</span>
              </div>
              <div className="mt-0.5 text-[20px] font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                {formatPersianNumber(report.validCount)}
              </div>
            </div>
            <div className="rounded-xl border border-[#E5E0F0] bg-white px-3.5 py-2.5 dark:border-[#2C273F] dark:bg-[#181524]">
              <div className="flex items-center gap-1 text-[11.5px] text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>هشدار</span>
              </div>
              <div className="mt-0.5 text-[20px] font-bold text-amber-700 tabular-nums dark:text-amber-400">
                {formatPersianNumber(report.warningCount)}
              </div>
            </div>
            <div className="rounded-xl border border-[#E5E0F0] bg-white px-3.5 py-2.5 dark:border-[#2C273F] dark:bg-[#181524]">
              <div className="flex items-center gap-1 text-[11.5px] text-rose-700 dark:text-rose-400">
                <XCircle className="h-3.5 w-3.5" />
                <span>دارای خطا</span>
              </div>
              <div className="mt-0.5 text-[20px] font-bold text-rose-700 tabular-nums dark:text-rose-400">
                {formatPersianNumber(report.errorCount)}
              </div>
            </div>
          </div>

          {/* Ordering & In-text Cross-check notices */}
          {(report.orderingIssues.length > 0 ||
            report.missingReferences.length > 0 ||
            report.uncitedReferences.length > 0 || report.uncertainMatches.length > 0) && (
            <div className="rounded-xl border border-[#E5E0F0] bg-[#FAF8FE] px-4 py-3 text-[12.5px] leading-6 text-[#4A435F] dark:border-[#2C273F] dark:bg-[#191625] dark:text-[#D1CBE3]">
              <div className="mb-1 font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                بررسی ترتیب و تطبیق ارجاعات درون‌متنی
              </div>
              <ul className="space-y-1">
                {report.orderingIssues.map((msg, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <AlertTriangle className="mt-1 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>{msg}</span>
                  </li>
                ))}
                {report.uncertainMatches.length > 0 && (
                  <li className="text-amber-700 dark:text-amber-400">ارجاع‌های با چند مدخل احتمالی؛ نیازمند بازبینی: {report.uncertainMatches.join('، ')}</li>
                )}
                {report.missingReferences.length > 0 && (
                  <li className="flex items-start gap-2">
                    <XCircle className="mt-1 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                    <span>
                      ارجاعات داخل متن بدون مدخل در فهرست منابع:{' '}
                      <span dir="ltr" className="font-mono text-[12px]">
                        {report.missingReferences.join(', ')}
                      </span>
                    </span>
                  </li>
                )}
                {report.uncitedReferences.length > 0 && (
                  <li className="flex items-start gap-2">
                    <AlertTriangle className="mt-1 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>
                      منابع ثبت‌شده بدون ارجاع در متن (ردیف):{' '}
                      {report.uncitedReferences.map((n) => formatPersianNumber(n)).join('، ')}
                    </span>
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* Per-entry results list */}
          <div className="divide-y divide-[#EFEBF7] overflow-hidden rounded-2xl border border-[#E5E0F0] bg-white dark:divide-[#262236] dark:border-[#2C273F] dark:bg-[#181524]">
            {report.entries.map((entry) => (
              <div key={entry.id} className="px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[12px] font-semibold">
                      {entry.status === 'valid' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>قالب اولیه درست</span>
                        </span>
                      ) : entry.status === 'warning' ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          <span>نیازمند بازبینی</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400">
                          <XCircle className="h-3.5 w-3.5" />
                          <span>خطای فرمت</span>
                        </span>
                      )}
                      <span aria-hidden="true" className="text-[#C7C0D6]">·</span>
                      <span className="text-[#78708D] tabular-nums dark:text-[#9D95B4]">
                        ردیف {formatPersianNumber(entry.index)}
                      </span>
                    </div>
                    <p
                      dir={/^[A-Za-z[\]"]/.test(entry.raw) ? 'ltr' : 'rtl'}
                      className={`mt-1.5 text-[13px] leading-6 text-[#231E34] dark:text-[#ECEAF5] ${
                        /^[A-Za-z[\]"]/.test(entry.raw) ? 'text-left' : 'text-right'
                      }`}
                    >
                      {entry.raw}
                    </p>
                  </div>
                </div>

                {entry.issues.length > 0 && (
                  <ul className="mt-2.5 space-y-1 border-t border-[#F4F1FA] pt-2 text-[12px] dark:border-[#242034]">
                    {entry.issues.map((issue, idx) => (
                      <li
                        key={idx}
                        className={`leading-5 ${
                          issue.severity === 'error'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        <span className="font-medium">{issue.message}</span>
                        {issue.hint && (
                          <span className="mr-1.5 text-[#6E6682] dark:text-[#A49DB8]">
                            — {issue.hint}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
