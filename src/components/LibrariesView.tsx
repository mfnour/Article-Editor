import { useState } from 'react';
import { FolderPlus, MessageSquarePlus, Trash2, Plus, Folder } from 'lucide-react';
import type {
  AcademicLevelProfile,
  ArticleFormatProfile,
  ChatSession,
  JournalProfile,
  Library,
} from '../types';
import { createId, formatPersianNumber } from '../utils/articleLogic';

interface LibrariesViewProps {
  libraries: Library[];
  chats: ChatSession[];
  journals: JournalProfile[];
  formats: ArticleFormatProfile[];
  levels: AcademicLevelProfile[];
  onAddLibrary: (lib: Library) => void;
  onDeleteLibrary: (id: string) => void;
  onAddCategory: (libraryId: string, name: string) => void;
  onDeleteCategory: (libraryId: string, categoryId: string) => void;
  onStartChatInLibrary: (libraryId: string, categoryId?: string) => void;
  onOpenChat: (chatId: string) => void;
}

export function LibrariesView({
  libraries,
  chats,
  journals,
  formats,
  levels,
  onAddLibrary,
  onDeleteLibrary,
  onAddCategory,
  onDeleteCategory,
  onStartChatInLibrary,
  onOpenChat,
}: LibrariesViewProps) {
  const [search, setSearch] = useState('');
  const filteredLibraries = libraries.filter(lib => [lib.name,lib.description || '',...lib.categories.map(c => c.name)].some(value => value.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())));
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [defaultJournalId, setDefaultJournalId] = useState('');
  const [defaultFormatId, setDefaultFormatId] = useState('');
  const [defaultLevelId, setDefaultLevelId] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [categoryInputs, setCategoryInputs] = useState<Record<string, string>>({});

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAddLibrary({
      id: createId('lib'),
      name: name.trim(),
      description: description.trim(),
      defaultJournalId: defaultJournalId || undefined,
      defaultFormatId: defaultFormatId || undefined,
      defaultLevelId: defaultLevelId || undefined,
      categories: [],
      createdAt: new Date().toISOString(),
    });
    setName('');
    setDescription('');
    setDefaultJournalId('');
    setDefaultFormatId('');
    setDefaultLevelId('');
    setShowCreateForm(false);
  };

  return (
    <div className="mx-auto max-w-[1040px] px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-bold text-[#1A1626] dark:text-[#F4F2FA]">
          کتابخانه‌ها و دسته‌بندی‌ها
        </h1>
        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl bg-[#6D28D9] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#5B21B6] dark:bg-[#7C3AED]"
        >
          <FolderPlus className="h-4 w-4" />
          <span>کتابخانه جدید</span>
        </button>
      </div>

      <input aria-label="جست‌وجوی کتابخانه و دسته‌بندی" placeholder="جست‌وجوی کتابخانه، توضیح یا دسته‌بندی…" value={search} onChange={e => setSearch(e.target.value)} className="mb-4 w-full rounded-xl border border-purple-200 bg-transparent p-3" />
      {filteredLibraries.length === 0 && search.trim() && <p className="mb-4">کتابخانه‌ای با این جست‌وجو یافت نشد.</p>}
      {showCreateForm && (
        <form
          onSubmit={handleCreate}
          className="mb-6 rounded-2xl border border-[#E4DFEF] bg-white p-5 dark:border-[#2C273F] dark:bg-[#181524]"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
                نام کتابخانه *
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="نام کتابخانه"
                className="w-full rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13.5px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
                توضیح کوتاه
              </label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="حوزه موضوعی یا پروژه"
                className="w-full rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13.5px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
                مجله پیش‌فرض
              </label>
              <select
                value={defaultJournalId}
                onChange={(e) => setDefaultJournalId(e.target.value)}
                className="w-full rounded-lg border border-[#DBD5E9] bg-white px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47] dark:bg-[#201C2E]"
              >
                <option value="">بدون پیش‌فرض</option>
                {journals.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
                  فرمت پیش‌فرض
                </label>
                <select
                  value={defaultFormatId}
                  onChange={(e) => setDefaultFormatId(e.target.value)}
                  className="w-full rounded-lg border border-[#DBD5E9] bg-white px-2.5 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47] dark:bg-[#201C2E]"
                >
                  <option value="">آزاد</option>
                  {formats.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
                  سطح پیش‌فرض
                </label>
                <select
                  value={defaultLevelId}
                  onChange={(e) => setDefaultLevelId(e.target.value)}
                  className="w-full rounded-lg border border-[#DBD5E9] bg-white px-2.5 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47] dark:bg-[#201C2E]"
                >
                  <option value="">آزاد</option>
                  {levels.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="rounded-lg px-3.5 py-2 text-[13px] text-[#5C5570] hover:bg-[#F3EFFB] dark:text-[#A9A2BD] dark:hover:bg-[#231E34]"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#6D28D9] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#5B21B6]"
            >
              ایجاد کتابخانه
            </button>
          </div>
        </form>
      )}

      {libraries.length === 0 ? (
        <div className="rounded-2xl border border-[#E6E1F0] bg-white px-6 py-12 text-center dark:border-[#2C273F] dark:bg-[#181524]">
          <p className="text-[14px] text-[#6E6783] dark:text-[#A39CB7]">
            هنوز کتابخانه‌ای ایجاد نشده است.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredLibraries.map((lib) => {
            const libChats = chats.filter((c) => c.libraryId === lib.id);
            const journal = journals.find((j) => j.id === lib.defaultJournalId);
            const catVal = categoryInputs[lib.id] || '';

            return (
              <div
                key={lib.id}
                className="flex flex-col rounded-2xl border border-[#E5E0F0] bg-white p-5 dark:border-[#2C273F] dark:bg-[#181524]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Folder className="h-4 w-4 shrink-0 text-[#6D28D9] dark:text-[#C4B5FD]" />
                      <h2 className="truncate text-[16px] font-bold text-[#1A1626] dark:text-[#F4F2FA]">
                        {lib.name}
                      </h2>
                    </div>
                    {lib.description && (
                      <p className="mt-1 text-[13px] text-[#6B6480] dark:text-[#A29BB6]">
                        {lib.description}
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#7D7592] tabular-nums dark:text-[#9189A8]">
                      <span>{formatPersianNumber(libChats.length)} گفت‌وگو</span>
                      {journal && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{journal.name}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onStartChatInLibrary(lib.id)}
                      title="گفت‌وگوی جدید در این کتابخانه"
                      aria-label={`گفت‌وگوی جدید در «${lib.name}»`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6D28D9] hover:bg-[#F2ECFD] dark:text-[#C4B5FD] dark:hover:bg-[#2A2044]"
                    >
                      <MessageSquarePlus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteLibrary(lib.id)}
                      aria-label={`حذف کتابخانه «${lib.name}»`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7A7390] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Categories */}
                <div className="mt-4 border-t border-[#F0ECF8] pt-3.5 dark:border-[#262236]">
                  <div className="mb-2 text-[12px] font-medium text-[#5A5370] dark:text-[#B5AEC9]">
                    دسته‌ها
                  </div>
                  <div className="space-y-1.5">
                    {lib.categories.map((cat) => {
                      const catCount = libChats.filter((c) => c.categoryId === cat.id).length;
                      return (
                        <div
                          key={cat.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-[#FAF8FE] px-3 py-1.5 text-[13px] dark:bg-[#201C2F]"
                        >
                          <button
                            type="button"
                            onClick={() => onStartChatInLibrary(lib.id, cat.id)}
                            className="flex min-w-0 flex-1 items-center justify-between text-right text-[#2C2640] hover:text-[#6D28D9] dark:text-[#E2DEF0] dark:hover:text-[#C4B5FD]"
                          >
                            <span className="truncate font-medium">{cat.name}</span>
                            <span className="mr-2 text-[11px] text-[#837B99] tabular-nums">
                              {formatPersianNumber(catCount)} چت
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCategory(lib.id, cat.id)}
                            aria-label={`حذف دسته «${cat.name}»`}
                            className="rounded p-1 text-[#827A97] hover:text-rose-600"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!catVal.trim()) return;
                      onAddCategory(lib.id, catVal.trim());
                      setCategoryInputs((prev) => ({ ...prev, [lib.id]: '' }));
                    }}
                    className="mt-2.5 flex gap-2"
                  >
                    <input
                      value={catVal}
                      onChange={(e) =>
                        setCategoryInputs((prev) => ({ ...prev, [lib.id]: e.target.value }))
                      }
                      placeholder="نام دسته جدید..."
                      aria-label={`افزودن دسته به ${lib.name}`}
                      className="min-w-0 flex-1 rounded-lg border border-[#DFD9ED] bg-transparent px-2.5 py-1.5 text-[12.5px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D4C7F8] bg-[#F5F0FE] px-2.5 py-1.5 text-[12px] font-medium text-[#5B21B6] hover:bg-[#EAE1FC] dark:border-[#4C368A] dark:bg-[#281F44] dark:text-[#DDD6FE]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>افزودن</span>
                    </button>
                  </form>
                </div>

                {/* Recent chats in library */}
                {libChats.length > 0 && (
                  <div className="mt-4 border-t border-[#F0ECF8] pt-3 dark:border-[#262236]">
                    <div className="mb-1.5 text-[11.5px] text-[#7D7592]">گفت‌وگوهای اخیر</div>
                    <div className="space-y-1">
                      {libChats.slice(0, 3).map((chat) => (
                        <button
                          key={chat.id}
                          type="button"
                          onClick={() => onOpenChat(chat.id)}
                          className="block w-full truncate rounded-md px-2 py-1 text-right text-[12.5px] text-[#453E5C] hover:bg-[#F3EFFC] hover:text-[#5B21B6] dark:text-[#C7C1DC] dark:hover:bg-[#241E38]"
                        >
                          {chat.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
