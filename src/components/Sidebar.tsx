import { useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  FileText,
  FolderKanban,
  MessageSquare,
  Moon,
  PanelRightClose,
  Pencil,
  Plus,
  Quote,
  Search,
  BookMarked,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ServerUsage,
  AppView,
  ChatSession,
  Library,
  UsageLogEntry,
  UsageSettings,
} from '../types';
import {
  computeUsageStats,
  formatPersianNumber,
  groupChatsByDate,
} from '../utils/articleLogic';
import { BrandAvatar } from './BrandAvatar';

interface SidebarProps {
  serverUsage?: ServerUsage | null;
  open: boolean;
  onCloseMobile: () => void;
  onCollapseDesktop: () => void;
  view: AppView;
  onSelectView: (view: AppView) => void;
  chats: ChatSession[];
  activeChatId: string | null;
  libraries: Library[];
  activeLibraryFilter: string | null;
  onSelectLibraryFilter: (libraryId: string | null) => void;
  onNewChat: (libraryId?: string, categoryId?: string) => void;
  onSelectChat: (chatId: string) => void;
  onRenameChat: (chatId: string, newTitle: string) => void;
  onDeleteChat: (chatId: string) => void;
  usageLogs: UsageLogEntry[];
  usageSettings: UsageSettings;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: typeof MessageSquare }> = [
  { id: 'chat', label: 'گفت‌وگو', icon: MessageSquare },
  { id: 'libraries', label: 'کتابخانه‌ها', icon: FolderKanban },
  { id: 'journals', label: 'مجلات و قالب‌ها', icon: BookOpen },
  { id: 'skills', label: 'مهارت‌ها (.md)', icon: BookMarked },
  { id: 'citations', label: 'ابزارهای ارزیابی', icon: Quote },
  { id: 'usage', label: 'مصرف روزانه', icon: BarChart3 },
];

export function Sidebar({
  open,
  onCloseMobile,
  onCollapseDesktop,
  view,
  onSelectView,
  chats,
  activeChatId,
  libraries,
  activeLibraryFilter,
  onSelectLibraryFilter,
  onNewChat,
  onSelectChat,
  onRenameChat,
  onDeleteChat,
  serverUsage,
  usageLogs,
  usageSettings,
  theme,
  onToggleTheme,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const usage = {todayTokens: serverUsage?.tokens ?? 0};
  const enforcedTokenLimit = serverUsage?.limits.dailyTokenLimit ?? usageSettings.dailyTokenLimit;
  const hasTokenLimit = enforcedTokenLimit > 0;
  const usagePct = hasTokenLimit
    ? Math.min(100, Math.round((usage.todayTokens / enforcedTokenLimit) * 100))
    : 0;

  const filteredChats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chats.filter((c) => {
      if (activeLibraryFilter && c.libraryId !== activeLibraryFilter) return false;
      if (!q) return true;
      return c.title.toLowerCase().includes(q);
    });
  }, [chats, search, activeLibraryFilter]);

  const grouped = useMemo(() => groupChatsByDate(filteredChats), [filteredChats]);

  const submitRename = (chatId: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) onRenameChat(chatId, trimmed);
    setEditingChatId(null);
  };

  const sidebarContent = (
    <aside
      aria-label="منوی اصلی و تاریخچه گفت‌وگو"
      className="flex h-full w-[276px] shrink-0 flex-col border-l border-[#E7E3F0] bg-[#F4F2F9] text-[#1D192B] dark:border-[#272336] dark:bg-[#16141F] dark:text-[#ECEAF5]"
    >
      {/* Brand header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-3.5">
        <button
          type="button"
          onClick={() => {
            onSelectView('chat');
            onSelectLibraryFilter(null);
            onCloseMobile();
          }}
          className="flex min-w-0 items-center gap-2.5 text-right focus:outline-none"
        >
          <BrandAvatar size="sm" />
          <span className="truncate text-[15px] font-bold tracking-tight whitespace-nowrap">
            چت آرتیکل
          </span>
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onCollapseDesktop}
            aria-label="بستن نوار کناری"
            className="hidden h-8 w-8 items-center justify-center rounded-lg text-[#655F7A] transition-colors hover:bg-[#E7E2F3] hover:text-[#1D192B] lg:flex dark:text-[#9D96B2] dark:hover:bg-[#242033] dark:hover:text-white"
          >
            <PanelRightClose className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="بستن منو"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#655F7A] transition-colors hover:bg-[#E7E2F3] lg:hidden dark:text-[#9D96B2] dark:hover:bg-[#242033]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Primary New Chat action */}
      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => {
            onNewChat(activeLibraryFilter || undefined);
            onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#6D28D9] px-3.5 py-2.5 text-[13.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#5B21B6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C3AED] dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span className="whitespace-nowrap">گفت‌وگوی جدید</span>
        </button>
      </div>

      {/* Navigation items */}
      <nav className="space-y-0.5 px-2.5 pb-3" aria-label="بخش‌های پلتفرم">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#E9E2FB] text-[#4C1D95] dark:bg-[#2C214A] dark:text-[#DDD6FE]'
                  : 'text-[#544E68] hover:bg-[#EAE6F4] hover:text-[#1D192B] dark:text-[#ABA4BE] dark:hover:bg-[#211D30] dark:hover:text-[#F4F2FA]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Search & Library filter */}
      <div className="border-t border-[#E7E3F0] px-3 pt-3 pb-2 dark:border-[#272336]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#7B7491]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو در تاریخچه..."
            aria-label="جستجو در تاریخچه گفت‌وگوها"
            className="w-full rounded-lg border border-[#DDD7EB] bg-white/80 py-1.5 pr-8 pl-2.5 text-[12.5px] text-[#1D192B] placeholder:text-[#867F9B] focus:border-[#7C3AED] focus:bg-white focus:outline-none dark:border-[#2F2A42] dark:bg-[#1C1927] dark:text-[#F1EFF8] dark:placeholder:text-[#746D8A]"
          />
        </div>

        {libraries.length > 0 && (
          <div className="mt-2">
            <select
              value={activeLibraryFilter || ''}
              onChange={(e) => onSelectLibraryFilter(e.target.value || null)}
              aria-label="فیلتر بر اساس کتابخانه"
              className="w-full rounded-lg border border-[#DDD7EB] bg-white/70 py-1.5 pr-2.5 pl-6 text-[12px] text-[#4E4861] focus:border-[#7C3AED] focus:outline-none dark:border-[#2F2A42] dark:bg-[#1C1927] dark:text-[#C8C2DC]"
            >
              <option value="">همه کتابخانه‌ها</option>
              {libraries.map((lib) => (
                <option key={lib.id} value={lib.id}>
                  {lib.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Scrollable chat history */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3">
        {grouped.length === 0 ? (
          <p className="px-2 py-6 text-center text-[12px] text-[#7D7692]">
            گفت‌وگویی یافت نشد.
          </p>
        ) : (
          grouped.map((group) => (
            <div key={group.label} className="mt-2.5">
              <div className="px-2 pb-1 text-[11px] font-medium text-[#7B7491] dark:text-[#8E87A5]">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((chat) => {
                  const isActive = view === 'chat' && activeChatId === chat.id;
                  const libName = libraries.find((l) => l.id === chat.libraryId)?.name;

                  if (editingChatId === chat.id) {
                    return (
                      <form
                        key={chat.id}
                        onSubmit={(e) => {
                          e.preventDefault();
                          submitRename(chat.id);
                        }}
                        className="px-1 py-1"
                      >
                        <input
                          autoFocus
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onBlur={() => submitRename(chat.id)}
                          aria-label="ویرایش عنوان گفت‌وگو"
                          className="w-full rounded-md border border-[#7C3AED] bg-white px-2 py-1 text-[12.5px] focus:outline-none dark:bg-[#1C1927]"
                        />
                      </form>
                    );
                  }

                  return (
                    <div
                      key={chat.id}
                      className={`group flex items-center gap-1 rounded-lg px-2 py-1.5 transition-colors ${
                        isActive
                          ? 'bg-[#E9E2FB] text-[#3B157A] dark:bg-[#2C214A] dark:text-[#EDE9FE]'
                          : 'text-[#3F3A52] hover:bg-[#EAE6F4] dark:text-[#CBC5DF] dark:hover:bg-[#211D30]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectChat(chat.id);
                          onSelectView('chat');
                          onCloseMobile();
                        }}
                        className="flex min-w-0 flex-1 items-start gap-2 text-right focus:outline-none"
                      >
                        <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-60" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-medium">
                            {chat.title}
                          </span>
                          {libName && (
                            <span className="block truncate text-[10.5px] text-[#78718E] dark:text-[#8E87A5]">
                              {libName}
                            </span>
                          )}
                        </span>
                      </button>
                      <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex group-focus-within:flex">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingChatId(chat.id);
                            setEditingTitle(chat.title);
                          }}
                          aria-label={`تغییر نام «${chat.title}»`}
                          className="rounded p-1 text-[#6C6682] hover:bg-white/70 hover:text-[#1D192B] dark:hover:bg-white/10"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteChat(chat.id);
                          }}
                          aria-label={`حذف «${chat.title}»`}
                          className="rounded p-1 text-[#6C6682] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Footer usage meter + theme switch */}
      <div className="border-t border-[#E7E3F0] p-3 dark:border-[#272336]">
        <button
          type="button"
          onClick={() => {
            onSelectView('usage');
            onCloseMobile();
          }}
          className="mb-2.5 block w-full rounded-xl border border-[#DFD9ED] bg-white/80 p-2.5 text-right transition-colors hover:border-[#C4B5FD] dark:border-[#2C273F] dark:bg-[#1C1927] dark:hover:border-[#5B21B6]"
        >
          <div className="flex items-center justify-between text-[11.5px]">
            <span className="font-medium text-[#423C56] dark:text-[#D5D0E6]">مصرف امروز</span>
            <span className="font-mono text-[11px] text-[#6D28D9] tabular-nums dark:text-[#C4B5FD]">
              {hasTokenLimit ? `${formatPersianNumber(usagePct)}٪` : '—'}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#ECE7F8] dark:bg-[#2A243C]">
            <div
              className="h-full rounded-full bg-[#6D28D9] transition-all duration-300 dark:bg-[#8B5CF6]"
              style={{ width: `${usagePct}%` }}
            />
          </div>
          <div className="mt-1 text-[10.5px] text-[#7A7390] tabular-nums dark:text-[#9089A8]">
            {hasTokenLimit
              ? `${formatPersianNumber(usage.todayTokens)} از ${formatPersianNumber(enforcedTokenLimit)} توکن`
              : `${formatPersianNumber(usage.todayTokens)} توکن`}
          </div>
        </button>

        <div className="flex items-center justify-between px-1">
          <span className="text-[11.5px] text-[#6E6884] dark:text-[#958EAD]">
            فضای کاری شخصی
          </span>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'فعال‌سازی حالت تاریک' : 'فعال‌سازی حالت روشن'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#DDD7EB] bg-white/70 text-[#4E4861] transition-colors hover:text-[#6D28D9] dark:border-[#2F2A42] dark:bg-[#1C1927] dark:text-[#CBC5DF] dark:hover:text-[#C4B5FD]"
          >
            {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <div className="hidden h-full lg:block">{sidebarContent}</div>

      {/* Mobile overlay drawer */}
      {open && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="h-full shadow-2xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label="بستن پس‌زمینه منو"
            onClick={onCloseMobile}
            className="flex-1 bg-black/35 backdrop-blur-[1px]"
          />
        </div>
      )}
    </>
  );
}
