import { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Download,
  FileCode2,
  FileText,
  Printer,
  X,
} from 'lucide-react';
import type { ArticleTypeProfile, JournalProfile } from '../types';
import { checkJournalCompliance, formatPersianNumber } from '../utils/articleLogic';
import {
  exportToDocx,
  exportToHtml,
  exportToLatex,
  exportToMarkdown,
  exportToText,
} from '../utils/exportArticle';
import { AnalysisToolsView } from './AnalysisToolsView';

interface ArtifactDrawerProps {
  open: boolean;
  title: string;
  content: string;
  onChangeTitle: (title: string) => void;
  onChangeContent: (content: string) => void;
  onClose: () => void;
  onPrintPdf: (title: string, content: string) => void;
  journal?: JournalProfile;
  journals: JournalProfile[];
  articleType?: ArticleTypeProfile;
}

export function ArtifactDrawer({
  open,
  title,
  content,
  onChangeTitle,
  onChangeContent,
  onClose,
  onPrintPdf,
  journal,
  journals,
  articleType,
}: ArtifactDrawerProps) {
  const [tab, setTab] = useState<'preview' | 'edit' | 'citations'>('preview');
  const [copied, setCopied] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);

  const compliance = useMemo(
    () => checkJournalCompliance(content, journal),
    [content, journal],
  );

  if (!open) return null;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleExport = async (format: 'docx' | 'pdf' | 'md' | 'html' | 'txt' | 'tex') => {
    setExportMenuOpen(false);
    const meta = {
      journalName: journal?.name,
      articleType: articleType?.name,
      citationStyle: journal?.citationStyle,
    };
    if (format === 'docx') {
      setExportBusy(true);
      try {
        await exportToDocx(content, title || 'مقاله', meta);
      } finally {
        setExportBusy(false);
      }
    } else if (format === 'pdf') {
      onPrintPdf(title || 'مقاله', content);
    } else if (format === 'md') {
      exportToMarkdown(content, title || 'article');
    } else if (format === 'html') {
      exportToHtml(content, title || 'مقاله', meta);
    } else if (format === 'txt') {
      exportToText(content, title || 'article');
    } else if (format === 'tex') {
      exportToLatex(content, title || 'article');
    }
  };

  const pct =
    compliance.wordLimit > 0
      ? Math.min(100, Math.round((compliance.wordCount / compliance.wordLimit) * 100))
      : 0;

  return (
    <section
      aria-label="پیش‌نمایش و خروجی مقاله"
      className="fixed inset-0 z-40 flex flex-col border-r border-[#E6E2F0] bg-white lg:static lg:h-full lg:w-[46%] lg:min-w-[400px] lg:max-w-[660px] dark:border-[#272336] dark:bg-[#14121D]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#EAE6F3] px-4 py-3 dark:border-[#252134]">
        <input
          type="text"
          value={title}
          onChange={(e) => onChangeTitle(e.target.value)}
          aria-label="عنوان سند مقاله"
          placeholder="عنوان مقاله..."
          className="min-w-0 flex-1 bg-transparent text-[14.5px] font-semibold text-[#181523] focus:outline-none dark:text-[#F1EFF8]"
        />
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="flex items-center rounded-lg bg-[#F3EFFB] p-0.5 dark:bg-[#221E32]">
            <button
              type="button"
              onClick={() => setTab('preview')}
              className={`rounded-md px-2.5 py-1 text-[12px] font-medium whitespace-nowrap transition-colors ${
                tab === 'preview'
                  ? 'bg-white text-[#4C1D95] shadow-sm dark:bg-[#31294B] dark:text-[#EDE9FE]'
                  : 'text-[#625B77] hover:text-[#1D192B] dark:text-[#A49DB8]'
              }`}
            >
              پیش‌نمایش
            </button>
            <button
              type="button"
              onClick={() => setTab('edit')}
              className={`rounded-md px-2.5 py-1 text-[12px] font-medium whitespace-nowrap transition-colors ${
                tab === 'edit'
                  ? 'bg-white text-[#4C1D95] shadow-sm dark:bg-[#31294B] dark:text-[#EDE9FE]'
                  : 'text-[#625B77] hover:text-[#1D192B] dark:text-[#A49DB8]'
              }`}
            >
              ویرایش
            </button>
            <button
              type="button"
              onClick={() => setTab('citations')}
              className={`rounded-md px-2.5 py-1 text-[12px] font-medium whitespace-nowrap transition-colors ${
                tab === 'citations'
                  ? 'bg-white text-[#4C1D95] shadow-sm dark:bg-[#31294B] dark:text-[#EDE9FE]'
                  : 'text-[#625B77] hover:text-[#1D192B] dark:text-[#A49DB8]'
              }`}
            >
              ارزیابی
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            aria-label="کپی متن مقاله"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E0F0] text-[#564F6B] hover:border-[#C4B5FD] hover:text-[#6D28D9] dark:border-[#2C273F] dark:text-[#ABA4BE]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          </button>

          <div className="relative">
            <button
              type="button"
              disabled={exportBusy}
              onClick={() => setExportMenuOpen((v) => !v)}
              className="flex h-8 items-center gap-1.5 rounded-lg bg-[#6D28D9] px-3 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#5B21B6] disabled:opacity-60 whitespace-nowrap dark:bg-[#7C3AED]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exportBusy ? 'در حال ساخت...' : 'خروجی'}</span>
            </button>

            {exportMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setExportMenuOpen(false)}
                />
                <div className="absolute top-10 left-0 z-20 w-48 overflow-hidden rounded-xl border border-[#E4DFEF] bg-white py-1 shadow-xl dark:border-[#2E2942] dark:bg-[#1D1A2A]">
                  <button
                    type="button"
                    onClick={() => handleExport('docx')}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-right text-[13px] text-[#221D32] hover:bg-[#F5F1FD] dark:text-[#ECEAF5] dark:hover:bg-[#29233D]"
                  >
                    <FileText className="h-4 w-4 text-[#6D28D9] dark:text-[#C4B5FD]" />
                    <span>فایل Word (.docx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('pdf')}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-right text-[13px] text-[#221D32] hover:bg-[#F5F1FD] dark:text-[#ECEAF5] dark:hover:bg-[#29233D]"
                  >
                    <Printer className="h-4 w-4 text-[#6D28D9] dark:text-[#C4B5FD]" />
                    <span>فایل PDF (چاپ استاندارد)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('md')}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-right text-[13px] text-[#221D32] hover:bg-[#F5F1FD] dark:text-[#ECEAF5] dark:hover:bg-[#29233D]"
                  >
                    <FileCode2 className="h-4 w-4 text-[#6D28D9] dark:text-[#C4B5FD]" />
                    <span>Markdown (.md)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('html')}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-right text-[13px] text-[#221D32] hover:bg-[#F5F1FD] dark:text-[#ECEAF5] dark:hover:bg-[#29233D]"
                  >
                    <FileText className="h-4 w-4 text-[#6D28D9] dark:text-[#C4B5FD]" />
                    <span>سند وب / Word (.html)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('tex')}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-right text-[13px] text-[#221D32] hover:bg-[#F5F1FD] dark:text-[#ECEAF5] dark:hover:bg-[#29233D]"
                  >
                    <FileCode2 className="h-4 w-4 text-[#6D28D9] dark:text-[#C4B5FD]" />
                    <span>LaTeX (.tex)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('txt')}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-right text-[13px] text-[#221D32] hover:bg-[#F5F1FD] dark:text-[#ECEAF5] dark:hover:bg-[#29233D]"
                  >
                    <FileText className="h-4 w-4 text-[#6D28D9] dark:text-[#C4B5FD]" />
                    <span>متن ساده (.txt)</span>
                  </button>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پیش‌نمایش مقاله"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B6480] hover:bg-[#F2EEF9] dark:text-[#9D96B2] dark:hover:bg-[#242033]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Journal compliance bar */}
      <div className="border-b border-[#EAE6F3] bg-[#FAF8FE] px-4 py-2.5 dark:border-[#252134] dark:bg-[#191625]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <div className="flex items-center gap-2 text-[#524B68] tabular-nums dark:text-[#BEB7D4]">
            <span>{formatPersianNumber(compliance.wordCount)} واژه</span>
            <span aria-hidden="true">·</span>
            <span>{formatPersianNumber(compliance.charCount)} نویسه</span>
            {journal && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  سقف {journal.name}: {formatPersianNumber(journal.wordLimit)}
                </span>
              </>
            )}
          </div>
          {compliance.isOverWordLimit && (
            <span className="font-medium text-rose-600 dark:text-rose-400">
              بیش از سقف مجاز مجله
            </span>
          )}
        </div>
        {journal && (
          <>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EBE6F6] dark:bg-[#2B2540]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  compliance.isOverWordLimit ? 'bg-rose-500' : 'bg-[#6D28D9] dark:bg-[#8B5CF6]'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px]">
              {journal.sections.map((sec) => {
                const covered = compliance.coveredSections.includes(sec);
                return (
                  <span
                    key={sec}
                    className={`inline-flex items-center gap-1 ${
                      covered
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-[#847C99] dark:text-[#8E87A4]'
                    }`}
                  >
                    {covered ? (
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                    ) : (
                      <Circle className="h-3 w-3 shrink-0" />
                    )}
                    <span>{sec}</span>
                  </span>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Editor, Preview, or Citation Validator body */}
      <div className="flex-1 overflow-y-auto px-5 py-5">
        {tab === 'preview' ? (
          <article className="article-prose mx-auto max-w-[72ch]">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
          </article>
        ) : tab === 'edit' ? (
          <textarea
            value={content}
            onChange={(e) => onChangeContent(e.target.value)}
            aria-label="ویرایشگر متن Markdown مقاله"
            className="h-full min-h-[420px] w-full resize-none bg-transparent text-[14px] leading-8 text-[#1C1829] focus:outline-none dark:text-[#EDEAF6]"
            placeholder="متن مقاله در قالب Markdown..."
          />
        ) : (
          <AnalysisToolsView
            mode="compact"
            controlledText={content}
            onApplyFixedText={onChangeContent}
            activeJournal={journal}
            journals={journals}
          />
        )}
      </div>
    </section>
  );
}
