import { useMemo, useState } from 'react';
import { MessageSquarePlus, Pencil, Plus, Trash2 } from 'lucide-react';
import type {
  AcademicLevelProfile,
  ArticleFormatProfile,
  ArticleTypeProfile,
  JournalProfile,
  ModelTierId,
} from '../types';
import { createId, formatPersianNumber } from '../utils/articleLogic';
import { ModelClassificationTable } from './ModelClassificationTable';

interface JournalsViewProps {
  journals: JournalProfile[];
  formats: ArticleFormatProfile[];
  levels: AcademicLevelProfile[];
  articleTypes: ArticleTypeProfile[];
  onSaveJournal: (journal: JournalProfile) => void;
  onDeleteJournal: (id: string) => void;
  onSaveFormat: (format: ArticleFormatProfile) => void;
  onDeleteFormat: (id: string) => void;
  onSaveLevel: (level: AcademicLevelProfile) => void;
  onDeleteLevel: (id: string) => void;
  onSaveArticleType: (type: ArticleTypeProfile) => void;
  onDeleteArticleType: (id: string) => void;
  onUseJournalInChat: (journalId: string) => void;
  onUseModelInChat?: (modelId: ModelTierId) => void;
  onUseAutoModelInChat?: () => void;
}

type TabId = 'journals' | 'formats' | 'levels' | 'types';

export function JournalsView({
  journals,
  formats,
  levels,
  articleTypes,
  onSaveJournal,
  onDeleteJournal,
  onSaveFormat,
  onDeleteFormat,
  onSaveLevel,
  onDeleteLevel,
  onSaveArticleType,
  onDeleteArticleType,
  onUseJournalInChat,
  onUseModelInChat,
  onUseAutoModelInChat,
}: JournalsViewProps) {
  const [tab, setTab] = useState<TabId>('journals');
  const [search, setSearch] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('');

  // Journal form state
  const [showJournalForm, setShowJournalForm] = useState(false);
  const [editingJournalId, setEditingJournalId] = useState<string | null>(null);
  const [jName, setJName] = useState('');
  const [jPublisher, setJPublisher] = useState('');
  const [jDiscipline, setJDiscipline] = useState('');
  const [jCitation, setJCitation] = useState('');
  const [jWordLimit, setJWordLimit] = useState('');
  const [jAbstractLimit, setJAbstractLimit] = useState('');
  const [jSections, setJSections] = useState('');
  const [jConstraints, setJConstraints] = useState('');
  const [jTemplate, setJTemplate] = useState('');

  // Simple CRUD forms for Format / Level / Type
  const [showFormatForm, setShowFormatForm] = useState(false);
  const [fName, setFName] = useState('');
  const [fStructure, setFStructure] = useState('');
  const [fDesc, setFDesc] = useState('');

  const [showLevelForm, setShowLevelForm] = useState(false);
  const [lName, setLName] = useState('');
  const [lTone, setLTone] = useState('');
  const [lRigor, setLRigor] = useState('');

  const [showTypeForm, setShowTypeForm] = useState(false);
  const [tName, setTName] = useState('');
  const [tPurpose, setTPurpose] = useState('');
  const [tSections, setTSections] = useState('');

  const openEditJournal = (j: JournalProfile) => {
    setEditingJournalId(j.id);
    setJName(j.name);
    setJPublisher(j.publisher);
    setJDiscipline(j.discipline);
    setJCitation(j.citationStyle);
    setJWordLimit(String(j.wordLimit));
    setJAbstractLimit(String(j.abstractWordLimit));
    setJSections(j.sections.join('، '));
    setJConstraints(j.constraints);
    setJTemplate(j.template);
    setShowJournalForm(true);
  };

  const resetJournalForm = () => {
    setEditingJournalId(null);
    setJName('');
    setJPublisher('');
    setJDiscipline('');
    setJCitation('');
    setJWordLimit('');
    setJAbstractLimit('');
    setJSections('');
    setJConstraints('');
    setJTemplate('');
    setShowJournalForm(false);
  };

  const submitJournal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!jName.trim()) return;
    const sectionsArr = jSections
      .split(/[،,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    onSaveJournal({
      id: editingJournalId || createId('journal'),
      name: jName.trim(),
      publisher: jPublisher.trim(),
      discipline: jDiscipline.trim(),
      citationStyle: jCitation.trim(),
      wordLimit: Math.max(0, Number(jWordLimit) || 0),
      abstractWordLimit: Math.max(0, Number(jAbstractLimit) || 0),
      sections: sectionsArr,
      constraints: jConstraints.trim(),
      template: jTemplate.trim(),
    });
    resetJournalForm();
  };

  const submitFormat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fName.trim()) return;
    onSaveFormat({
      id: createId('fmt'),
      name: fName.trim(),
      structure: fStructure.trim(),
      description: fDesc.trim(),
    });
    setFName('');
    setFStructure('');
    setFDesc('');
    setShowFormatForm(false);
  };

  const submitLevel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lName.trim()) return;
    onSaveLevel({
      id: createId('lvl'),
      name: lName.trim(),
      toneGuideline: lTone.trim(),
      rigorNote: lRigor.trim(),
    });
    setLName('');
    setLTone('');
    setLRigor('');
    setShowLevelForm(false);
  };

  const submitType = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tName.trim()) return;
    onSaveArticleType({
      id: createId('type'),
      name: tName.trim(),
      purpose: tPurpose.trim(),
      recommendedSections: tSections
        .split(/[،,]/)
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setTName('');
    setTPurpose('');
    setTSections('');
    setShowTypeForm(false);
  };

  const disciplines = useMemo(
    () => Array.from(new Set(journals.map((j) => j.discipline).filter(Boolean))),
    [journals],
  );

  const q = search.trim().toLowerCase();
  const filteredJournals = journals.filter((j) => {
    if (disciplineFilter && j.discipline !== disciplineFilter) return false;
    if (!q) return true;
    return (
      j.name.toLowerCase().includes(q) ||
      j.discipline.toLowerCase().includes(q) ||
      j.publisher.toLowerCase().includes(q) ||
      j.citationStyle.toLowerCase().includes(q)
    );
  });

  const filteredFormats = formats.filter(
    (f) =>
      !q ||
      f.name.toLowerCase().includes(q) ||
      f.structure.toLowerCase().includes(q) ||
      f.description.toLowerCase().includes(q),
  );

  const filteredLevels = levels.filter(
    (l) =>
      !q ||
      l.name.toLowerCase().includes(q) ||
      l.toneGuideline.toLowerCase().includes(q) ||
      l.rigorNote.toLowerCase().includes(q),
  );

  const filteredTypes = articleTypes.filter(
    (t) =>
      !q ||
      t.name.toLowerCase().includes(q) ||
      t.purpose.toLowerCase().includes(q) ||
      t.recommendedSections.some((s) => s.toLowerCase().includes(q)),
  );

  return (
    <div className="mx-auto max-w-[1080px] px-4 py-8 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-bold text-[#1A1626] dark:text-[#F4F2FA]">
          مجلات، فرمت‌ها و مدل‌های مقاله
        </h1>

        <button
          type="button"
          onClick={() => {
            if (tab === 'journals') {
              resetJournalForm();
              setShowJournalForm(true);
            } else if (tab === 'formats') {
              setShowFormatForm((v) => !v);
            } else if (tab === 'levels') {
              setShowLevelForm((v) => !v);
            } else {
              setShowTypeForm((v) => !v);
            }
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#5B21B6] dark:bg-[#7C3AED]"
        >
          <Plus className="h-4 w-4" />
          <span>
            {tab === 'journals'
              ? 'افزودن مجله'
              : tab === 'formats'
                ? 'افزودن فرمت'
                : tab === 'levels'
                  ? 'افزودن سطح'
                  : 'افزودن مدل مقاله'}
          </span>
        </button>
      </div>

      {/* Segmented tabs + Filter bar */}
      <div className="mb-6 space-y-3">
        <div
          role="tablist"
          aria-label="بخش‌های مجلات و قالب‌ها"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-[#EFEBF7] p-1 dark:bg-[#1E1A2C]"
        >
          {(
            [
              { id: 'journals', label: 'مجلات علمی', count: journals.length },
              { id: 'formats', label: 'فرمت‌ها', count: formats.length },
              { id: 'levels', label: 'سطوح علمی', count: levels.length },
              { id: 'types', label: 'مدل‌های مقاله', count: articleTypes.length },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                tab === t.id
                  ? 'bg-white text-[#4C1D95] shadow-sm dark:bg-[#2F264A] dark:text-[#EDE9FE]'
                  : 'text-[#5C5570] hover:text-[#1D192B] dark:text-[#A69FBB]'
              }`}
            >
              <span>{t.label}</span>
              <span className="mr-1.5 text-[11.5px] opacity-75 tabular-nums">
                ({formatPersianNumber(t.count)})
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {tab === 'journals' && (
            <select
              value={disciplineFilter}
              onChange={(e) => setDisciplineFilter(e.target.value)}
              aria-label="فیلتر بر اساس حوزه علمی"
              className="rounded-xl border border-[#DFD9ED] bg-white px-3 py-2 text-[13px] text-[#352F48] focus:border-[#7C3AED] focus:outline-none dark:border-[#2F2A42] dark:bg-[#181524] dark:text-[#DFDBF0]"
            >
              <option value="">همه حوزه‌ها ({formatPersianNumber(journals.length)})</option>
              {disciplines.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          )}
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'journals'
                ? 'جستجوی مجله، ناشر یا سبک ارجاع...'
                : tab === 'formats'
                  ? 'جستجو در فرمت‌ها...'
                  : tab === 'levels'
                    ? 'جستجو در سطوح علمی...'
                    : 'جستجو در مدل‌های مقاله...'
            }
            aria-label="جستجو در فهرست فعلی"
            className="min-w-[240px] flex-1 max-w-[380px] rounded-xl border border-[#DFD9ED] bg-white px-3.5 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#2F2A42] dark:bg-[#181524]"
          />
        </div>
      </div>

      {/* JOURNALS TAB */}
      {tab === 'journals' && (
        <>
          {showJournalForm && (
            <form
              onSubmit={submitJournal}
              className="mb-6 rounded-2xl border border-[#E4DFEF] bg-white p-5 dark:border-[#2C273F] dark:bg-[#181524]"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
                    نام مجله *
                  </label>
                  <input
                    required
                    value={jName}
                    onChange={(e) => setJName(e.target.value)}
                    placeholder="نام مجله"
                    className="w-full rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
                    ناشر
                  </label>
                  <input
                    value={jPublisher}
                    onChange={(e) => setJPublisher(e.target.value)}
                    placeholder="Elsevier / Springer / IEEE"
                    className="w-full rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
                    حوزه علمی
                  </label>
                  <input
                    value={jDiscipline}
                    onChange={(e) => setJDiscipline(e.target.value)}
                    placeholder="هوش مصنوعی، پزشکی، مدیریت..."
                    className="w-full rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
                    شیوه ارجاع‌دهی
                  </label>
                  <input
                    value={jCitation}
                    onChange={(e) => setJCitation(e.target.value)}
                    placeholder="APA 7th / IEEE / Vancouver"
                    className="w-full rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
                    سقف کل کلمات
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={jWordLimit}
                    onChange={(e) => setJWordLimit(e.target.value)}
                    className="w-full rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] tabular-nums focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
                    سقف کلمات چکیده
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={jAbstractLimit}
                    onChange={(e) => setJAbstractLimit(e.target.value)}
                    className="w-full rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] tabular-nums focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
                    بخش‌های الزامی (با ویرگول جدا کنید)
                  </label>
                  <input
                    value={jSections}
                    onChange={(e) => setJSections(e.target.value)}
                    className="w-full rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
                    محدودیت‌ها و ضوابط نگارشی
                  </label>
                  <input
                    value={jConstraints}
                    onChange={(e) => setJConstraints(e.target.value)}
                    placeholder="محدودیت شکل و جدول، ساختار چکیده، قواعد داوری..."
                    className="w-full rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
                    تمپلیت ساختار مقاله (Markdown)
                  </label>
                  <textarea
                    rows={5}
                    value={jTemplate}
                    onChange={(e) => setJTemplate(e.target.value)}
                    placeholder="# عنوان\n\n## چکیده\n..."
                    className="w-full rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] leading-6 focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
                  />
                </div>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={resetJournalForm}
                  className="rounded-lg px-3.5 py-2 text-[13px] text-[#5C5570] hover:bg-[#F3EFFB] dark:text-[#A9A2BD]"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#6D28D9] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#5B21B6]"
                >
                  {editingJournalId ? 'ذخیره تغییرات' : 'ثبت مجله'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredJournals.map((j) => (
              <div
                key={j.id}
                className="flex flex-col rounded-2xl border border-[#E5E0F0] bg-white p-5 dark:border-[#2C273F] dark:bg-[#181524]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-[16px] font-bold text-[#1A1626] dark:text-[#F4F2FA]">
                      {j.name}
                    </h2>
                    {(j.publisher || j.discipline || j.citationStyle) && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-[#736B88] dark:text-[#9D95B4]">
                        {[j.publisher, j.discipline, j.citationStyle]
                          .filter(Boolean)
                          .map((meta, idx, arr) => (
                            <span key={idx} className="inline-flex items-center gap-1.5">
                              <span>{meta}</span>
                              {idx < arr.length - 1 && <span aria-hidden="true">·</span>}
                            </span>
                          ))}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditJournal(j)}
                      aria-label={`ویرایش ${j.name}`}
                      className="rounded-lg p-1.5 text-[#706885] hover:bg-[#F3EFFB] hover:text-[#5B21B6] dark:hover:bg-[#241E38]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteJournal(j.id)}
                      aria-label={`حذف ${j.name}`}
                      className="rounded-lg p-1.5 text-[#706885] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {(j.wordLimit > 0 || j.abstractWordLimit > 0) && (
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#4E4764] tabular-nums dark:text-[#C5BFD9]">
                    {j.wordLimit > 0 && (
                      <span>سقف مقاله: {formatPersianNumber(j.wordLimit)} واژه</span>
                    )}
                    {j.wordLimit > 0 && j.abstractWordLimit > 0 && (
                      <span aria-hidden="true">·</span>
                    )}
                    {j.abstractWordLimit > 0 && (
                      <span>چکیده: {formatPersianNumber(j.abstractWordLimit)} واژه</span>
                    )}
                  </div>
                )}

                {j.sections.length > 0 && (
                  <p className="mt-2.5 text-[12.5px] leading-6 text-[#5E5773] dark:text-[#AAA3BF]">
                    <strong className="font-semibold text-[#3B344F] dark:text-[#DFDBF0]">
                      ساختار:{' '}
                    </strong>
                    {j.sections.join(' ← ')}
                  </p>
                )}

                {j.constraints && (
                  <p className="mt-2 text-[12.5px] leading-6 text-[#6D6582] dark:text-[#9D95B4]">
                    {j.constraints}
                  </p>
                )}

                <div className="mt-auto pt-4">
                  <button
                    type="button"
                    onClick={() => onUseJournalInChat(j.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D7CBF9] bg-[#F5F1FE] px-3 py-1.5 text-[12.5px] font-medium text-[#5B21B6] transition-colors hover:bg-[#EAE1FC] dark:border-[#4F3991] dark:bg-[#281F44] dark:text-[#DDD6FE]"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    <span>شروع گفت‌وگو با این مجله</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
          {filteredJournals.length === 0 && (
            <div className="rounded-2xl border border-[#E5E0F0] bg-white px-6 py-10 text-center text-[13.5px] text-[#736B88] dark:border-[#2C273F] dark:bg-[#181524] dark:text-[#9D95B4]">
              {journals.length === 0
                ? 'هنوز مجله‌ای ثبت نشده است.'
                : 'مجله‌ای مطابق جستجو یا حوزه انتخابی یافت نشد.'}
            </div>
          )}
        </>
      )}

      {/* FORMATS TAB */}
      {tab === 'formats' && (
        <>
          {showFormatForm && (
            <form
              onSubmit={submitFormat}
              className="mb-5 grid grid-cols-1 gap-3 rounded-2xl border border-[#E4DFEF] bg-white p-5 sm:grid-cols-3 dark:border-[#2C273F] dark:bg-[#181524]"
            >
              <input
                required
                value={fName}
                onChange={(e) => setFName(e.target.value)}
                placeholder="نام فرمت"
                className="rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
              />
              <input
                value={fStructure}
                onChange={(e) => setFStructure(e.target.value)}
                placeholder="توالی بخش‌ها"
                className="rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
              />
              <input
                value={fDesc}
                onChange={(e) => setFDesc(e.target.value)}
                placeholder="توضیح کاربرد"
                className="rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
              />
              <div className="sm:col-span-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowFormatForm(false)}
                  className="rounded-lg px-3 py-1.5 text-[13px] text-[#5C5570]"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#6D28D9] px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-[#5B21B6]"
                >
                  ثبت فرمت
                </button>
              </div>
            </form>
          )}
          <div className="divide-y divide-[#ECE7F4] overflow-hidden rounded-2xl border border-[#E5E0F0] bg-white dark:divide-[#262236] dark:border-[#2C273F] dark:bg-[#181524]">
            {filteredFormats.map((f) => (
              <div key={f.id} className="flex items-start justify-between gap-4 px-5 py-4">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                    {f.name}
                  </h3>
                  {f.structure && (
                    <p className="mt-1 text-[12.5px] text-[#6D28D9] dark:text-[#C4B5FD]">
                      {f.structure}
                    </p>
                  )}
                  {f.description && (
                    <p className="mt-0.5 text-[12.5px] text-[#6B6480] dark:text-[#9F98B4]">
                      {f.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteFormat(f.id)}
                  aria-label={`حذف فرمت ${f.name}`}
                  className="rounded-lg p-1.5 text-[#7A7390] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          {filteredFormats.length === 0 && (
            <div className="rounded-2xl border border-[#E5E0F0] bg-white px-6 py-10 text-center text-[13.5px] text-[#736B88] dark:border-[#2C273F] dark:bg-[#181524] dark:text-[#9D95B4]">
              {formats.length === 0
                ? 'هنوز فرمتی ثبت نشده است.'
                : 'فرمتی مطابق جستجو یافت نشد.'}
            </div>
          )}
        </>
      )}

      {/* LEVELS TAB */}
      {tab === 'levels' && (
        <>
          {showLevelForm && (
            <form
              onSubmit={submitLevel}
              className="mb-5 grid grid-cols-1 gap-3 rounded-2xl border border-[#E4DFEF] bg-white p-5 sm:grid-cols-3 dark:border-[#2C273F] dark:bg-[#181524]"
            >
              <input
                required
                value={lName}
                onChange={(e) => setLName(e.target.value)}
                placeholder="عنوان سطح علمی"
                className="rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
              />
              <input
                value={lTone}
                onChange={(e) => setLTone(e.target.value)}
                placeholder="راهنمای لحن"
                className="rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
              />
              <input
                value={lRigor}
                onChange={(e) => setLRigor(e.target.value)}
                placeholder="معیار دقت و سخت‌گیری"
                className="rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
              />
              <div className="sm:col-span-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLevelForm(false)}
                  className="rounded-lg px-3 py-1.5 text-[13px] text-[#5C5570]"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#6D28D9] px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-[#5B21B6]"
                >
                  ثبت سطح
                </button>
              </div>
            </form>
          )}
          <div className="divide-y divide-[#ECE7F4] overflow-hidden rounded-2xl border border-[#E5E0F0] bg-white dark:divide-[#262236] dark:border-[#2C273F] dark:bg-[#181524]">
            {filteredLevels.map((l) => (
              <div key={l.id} className="flex items-start justify-between gap-4 px-5 py-4">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                    {l.name}
                  </h3>
                  {l.toneGuideline && (
                    <p className="mt-1 text-[12.5px] text-[#57506B] dark:text-[#BDB6D1]">
                      {l.toneGuideline}
                    </p>
                  )}
                  {l.rigorNote && (
                    <p className="mt-0.5 text-[12.5px] text-[#756D8A] dark:text-[#9890AE]">
                      {l.rigorNote}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteLevel(l.id)}
                  aria-label={`حذف سطح ${l.name}`}
                  className="rounded-lg p-1.5 text-[#7A7390] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          {filteredLevels.length === 0 && (
            <div className="rounded-2xl border border-[#E5E0F0] bg-white px-6 py-10 text-center text-[13.5px] text-[#736B88] dark:border-[#2C273F] dark:bg-[#181524] dark:text-[#9D95B4]">
              {levels.length === 0
                ? 'هنوز سطح علمی ثبت نشده است.'
                : 'سطح علمی مطابق جستجو یافت نشد.'}
            </div>
          )}

          {/* Model Intelligence & Power Classification Matrix */}
          <div className="mt-8 space-y-3">
            <div>
              <h2 className="text-[17px] font-bold text-[#1A1626] dark:text-[#F4F2FA]">
                طبقه‌بندی مدل‌های هوش مصنوعی بر اساس شدت پردازش و دقت علمی
              </h2>
              <p className="mt-1 text-[12.5px] text-[#6B6480] dark:text-[#9D95B4]">
                هرچه سطح عددی بالاتر باشد، مدل هوشمندتر، دقیق‌تر و برای تحلیل‌های پیچیده‌تر مناسب‌تر است.
              </p>
            </div>
            <ModelClassificationTable
              variant="full"
              actionLabel="شروع گفت‌وگو"
              onSelectAutoMode={onUseAutoModelInChat}
              onSelectModel={(modelId) => {
                if (onUseModelInChat) onUseModelInChat(modelId);
              }}
            />
          </div>
        </>
      )}

      {/* ARTICLE TYPES TAB */}
      {tab === 'types' && (
        <>
          {showTypeForm && (
            <form
              onSubmit={submitType}
              className="mb-5 grid grid-cols-1 gap-3 rounded-2xl border border-[#E4DFEF] bg-white p-5 sm:grid-cols-2 dark:border-[#2C273F] dark:bg-[#181524]"
            >
              <input
                required
                value={tName}
                onChange={(e) => setTName(e.target.value)}
                placeholder="نام مدل یا نوع مقاله"
                className="rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
              />
              <input
                value={tPurpose}
                onChange={(e) => setTPurpose(e.target.value)}
                placeholder="هدف اصلی این نوع مقاله"
                className="rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
              />
              <input
                value={tSections}
                onChange={(e) => setTSections(e.target.value)}
                placeholder="بخش‌های پیشنهادی (با ویرگول)"
                className="sm:col-span-2 rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
              />
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowTypeForm(false)}
                  className="rounded-lg px-3 py-1.5 text-[13px] text-[#5C5570]"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#6D28D9] px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-[#5B21B6]"
                >
                  ثبت مدل مقاله
                </button>
              </div>
            </form>
          )}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredTypes.map((t) => (
              <div
                key={t.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-[#E5E0F0] bg-white p-4 dark:border-[#2C273F] dark:bg-[#181524]"
              >
                <div>
                  <h3 className="text-[15px] font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                    {t.name}
                  </h3>
                  {t.purpose && (
                    <p className="mt-1 text-[12.5px] text-[#665F7B] dark:text-[#A9A2BD]">
                      {t.purpose}
                    </p>
                  )}
                  <p className="mt-1.5 text-[12px] text-[#7D7592] dark:text-[#8E87A4]">
                    {t.recommendedSections.join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteArticleType(t.id)}
                  aria-label={`حذف نوع مقاله ${t.name}`}
                  className="rounded-lg p-1.5 text-[#7A7390] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          {filteredTypes.length === 0 && (
            <div className="rounded-2xl border border-[#E5E0F0] bg-white px-6 py-10 text-center text-[13.5px] text-[#736B88] dark:border-[#2C273F] dark:bg-[#181524] dark:text-[#9D95B4]">
              {articleTypes.length === 0
                ? 'هنوز مدل مقاله‌ای ثبت نشده است.'
                : 'مدل مقاله‌ای مطابق جستجو یافت نشد.'}
            </div>
          )}
        </>
      )}
    </div>
  );
}
