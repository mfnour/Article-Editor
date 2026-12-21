import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Menu, PanelRightOpen, Plus } from 'lucide-react';
import type {
  AcademicLevelProfile,
  AppView,
  ArticleFormatProfile,
  ArticleTypeProfile,
  ChatAttachment,
  ChatMessage,
  ChatSession,
  JournalProfile,
  Library,
  ModelTierId,
  SkillFile,
  StoredAppState,
  UsageLogEntry,
  UsageSettings,
  ServerUsage,
} from './types';
import { DEFAULT_MODEL_ID, getModelConfig } from './data/defaults';
import {
  composeSystemInstruction,
  createId,
  estimateTokens,
} from './utils/articleLogic';
import { selectModelForPrompt } from './utils/modelRouter';
import { WorkspaceClient, StorageError, downloadWorkspace } from './utils/storage';
import { Sidebar } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { ArtifactDrawer } from './components/ArtifactDrawer';
import { LibrariesView } from './components/LibrariesView';
import { JournalsView } from './components/JournalsView';
import { SkillsView } from './components/SkillsView';
import { UsageView } from './components/UsageView';
import { AnalysisToolsView } from './components/AnalysisToolsView';
import { BrandAvatar } from './components/BrandAvatar';

export default function App({ initialState, client, onReload, onLogout }: { initialState: StoredAppState; client: WorkspaceClient; onReload: () => Promise<void>; onLogout: () => Promise<void> }) {
  const [state, setState] = useState(initialState);
  const [serverUsage, setServerUsage] = useState<ServerUsage | null>(null);
  const [usageError, setUsageError] = useState('');
  async function refreshUsage() {
    try {
      const response = await fetch('/api/usage', {cache:'no-store'});
      const body = await response.json();
      if (!response.ok) throw Error(body.error || 'بارگیری مصرف ناموفق بود.');
      setServerUsage(body); setUsageError('');
    } catch (error) { setUsageError(error instanceof Error ? error.message : 'ارتباط ناموفق بود.'); }
  }
  const [view, setView] = useState<AppView>('chat');
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);
  const [sidebarCollapsedDesktop, setSidebarCollapsedDesktop] = useState(false);
  const [activeLibraryFilter, setActiveLibraryFilter] = useState<string | null>(null);

  const [draftConfig, setDraftConfig] = useState<{
    libraryId?: string;
    categoryId?: string;
    journalId?: string;
    formatId?: string;
    levelId?: string;
    articleTypeId?: string;
    modelId: ModelTierId;
    autoModel?: boolean;
  }>({
    journalId: undefined,
    formatId: undefined,
    levelId: undefined,
    articleTypeId: undefined,
    modelId: DEFAULT_MODEL_ID,
    autoModel: true,
  });

  const [draftMessageId, setDraftMessageId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState('ذخیره شد');
  const [saveError, setSaveError] = useState<StorageError | null>(null);
  const [retry, setRetry] = useState(0);
  const [leaving, setLeaving] = useState(false);

  const [printPayload, setPrintPayload] = useState<{
    title: string;
    content: string;
    journalName?: string;
  } | null>(null);

  const [isStreaming, setIsStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isStreaming) void refreshUsage();
    const timer = view === 'usage' ? setInterval(() => void refreshUsage(), 15000) : undefined;
    return () => clearInterval(timer);
  }, [isStreaming, state.usageSettings, view]);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', state.theme === 'dark');
  }, [state.theme]);

  async function persist() {
    setSaveStatus('در حال ذخیره…');
    try { await client.save(state); setSaveStatus('ذخیره شد'); setSaveError(null); return true; }
    catch (error) {
      setSaveStatus('ذخیره ناموفق');
      setSaveError(error instanceof StorageError ? error : new StorageError('اتصال به سرور ناموفق بود.'));
      return false;
    }
  }
  useEffect(() => {
    if (leaving || state === initialState && retry === 0) return;
    setSaveStatus('در انتظار ذخیره…');
    const timer = setTimeout(() => void persist(), 500);
    const flush = () => { void client.save(state).catch(() => {}); };
    window.addEventListener('pagehide', flush);
    return () => { clearTimeout(timer); window.removeEventListener('pagehide', flush); };
  }, [state, retry, client, leaving]);
  useEffect(() => {
    if (saveStatus === 'ذخیره شد') void refreshUsage();
  }, [saveStatus, state.usageSettings]);

  async function leave() {
    if (isStreaming || leaving) return;
    setLeaving(true);
    try { if (await persist()) await onLogout(); }
    catch { setSaveError(new StorageError('خروج ناموفق بود. دوباره تلاش کنید.')); }
    finally { setLeaving(false); }
  }

  const activeChat = useMemo(
    () => state.chats.find((c) => c.id === state.activeChatId) || null,
    [state.chats, state.activeChatId],
  );

  const draftMessage = activeChat?.messages.find(m => m.id === draftMessageId);
  const draft = draftMessage?.draft ?? { title: activeChat?.title ?? '', content: draftMessage?.content ?? '' };
  function editDraft(patch: Partial<typeof draft>) {
    setState(prev => ({ ...prev, chats: prev.chats.map(chat => chat.id !== activeChat?.id ? chat : {
      ...chat, messages: chat.messages.map(m => m.id !== draftMessageId ? m : {
        ...m, draft: { ...(m.draft ?? { title: chat.title, content: m.content }), ...patch }
      })
    }) }));
  }

  const currentJournalId = activeChat ? activeChat.journalId : draftConfig.journalId;
  const currentArticleTypeId = activeChat
    ? activeChat.articleTypeId
    : draftConfig.articleTypeId;
  const activeJournal = state.journals.find((j) => j.id === currentJournalId);
  const activeArticleType = state.articleTypes.find((t) => t.id === currentArticleTypeId);

  const handleNewChat = (libraryId?: string, categoryId?: string) => {
    const lib = state.libraries.find((l) => l.id === libraryId);
    setDraftConfig((prev) => ({
      ...prev,
      libraryId: libraryId || undefined,
      categoryId: categoryId || undefined,
      journalId: lib?.defaultJournalId || prev.journalId,
      formatId: lib?.defaultFormatId || prev.formatId,
      levelId: lib?.defaultLevelId || prev.levelId,
    }));
    setState((prev) => ({ ...prev, activeChatId: null }));
    setDraftMessageId(null);
    setView('chat');
  };

  const handleUpdateConfig = (patch: Partial<typeof draftConfig>) => {
    if (activeChat) {
      setState((prev) => ({
        ...prev,
        chats: prev.chats.map((c) =>
          c.id === activeChat.id
            ? { ...c, ...patch, updatedAt: new Date().toISOString() }
            : c,
        ),
      }));
    } else {
      setDraftConfig((prev) => ({ ...prev, ...patch }));
    }
  };

  const streamAssistantResponse = async (
    targetChat: ChatSession,
    historyMessages: ChatMessage[],
  ) => {
    const modelCfg = getModelConfig(targetChat.modelId);
    const journal = state.journals.find((j) => j.id === targetChat.journalId);
    const format = state.formats.find((f) => f.id === targetChat.formatId);
    const level = state.levels.find((l) => l.id === targetChat.levelId);
    const articleType = state.articleTypes.find((t) => t.id === targetChat.articleTypeId);
    const lib = state.libraries.find((l) => l.id === targetChat.libraryId);
    const cat = lib?.categories.find((c) => c.id === targetChat.categoryId);

    const systemInstruction = composeSystemInstruction({
      journal,
      format,
      level,
      articleType,
      skills: state.skills,
      libraryName: lib?.name,
      categoryName: cat?.name,
    });

    const assistantMsgId = createId('msg');
    const placeholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
      modelId: targetChat.modelId,
    };

    setState((prev) => ({
      ...prev,
      chats: prev.chats.map((c) =>
        c.id === targetChat.id
          ? {
              ...c,
              messages: [...historyMessages, placeholder],
              updatedAt: new Date().toISOString(),
            }
          : c,
      ),
    }));

    setIsStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;

    let accumulated = '';
    let inputTokens = estimateTokens(
      systemInstruction + historyMessages.map((m) => m.content).join('\n'),
    );
    let outputTokens = 0;
    let completed = false;
    let actualModelId = modelCfg.id;

    try {
      const response = await fetch('/api/article/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: modelCfg.apiModel,
          autoModel: targetChat.autoModel,
          systemInstruction,
          usageSettings: state.usageSettings,
          messages: historyMessages.filter(m => !m.error && (m.content || m.attachments?.length)).slice(-12).map((m, index, recent) => ({
            role: m.role,
            content: m.content,
            attachments: index >= recent.length - 3 ? m.attachments?.map((a) => ({
              name: a.name,
              mimeType: a.mimeType,
              kind: a.kind,
              data: a.data,
              extractedText: a.extractedText,
            })) : undefined,
          })),
        }),
      });

      if (!response.ok) {
        const errData = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || `خطا در ارتباط با سرور (${response.status})`);
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('جریان پاسخ در دسترس نیست.');
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const chunk of parts) {
          const line = chunk.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          let evt: {
            type?: string;
            text?: string;
            error?: string;
            usage?: { inputTokens?: number; outputTokens?: number };
            model?: string;
          };
          try {
            evt = JSON.parse(jsonStr);
          } catch {
            continue;
          }

          if (evt.type === 'delta' && evt.text) {
            accumulated += evt.text;
            setState((prev) => ({
              ...prev,
              chats: prev.chats.map((c) =>
                c.id === targetChat.id
                  ? {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.id === assistantMsgId ? { ...m, content: accumulated } : m,
                      ),
                    }
                  : c,
              ),
            }));
          } else if (evt.type === 'done' && evt.usage) {
            completed = true;
            actualModelId = evt.model || actualModelId;
            inputTokens = evt.usage.inputTokens || inputTokens;
            outputTokens = evt.usage.outputTokens || estimateTokens(accumulated);
          } else if (evt.type === 'error') {
            throw new Error(evt.error || 'خطای نامشخص در تولید پاسخ.');
          }
        }
      }

      if (!completed) throw Error('پاسخ مدل پیش از تکمیل قطع شد.');
      if (!outputTokens && accumulated) {
        outputTokens = estimateTokens(accumulated);
      }

      const logEntry: UsageLogEntry = {
        id: createId('ul'),
        timestamp: new Date().toISOString(),
        chatId: targetChat.id,
        chatTitle: targetChat.title,
        modelId: actualModelId,
        inputTokens,
        outputTokens,
        quotaUnits: (inputTokens + outputTokens) * getModelConfig(actualModelId).quotaMultiplier,
      };
      setState((prev) => ({
        ...prev,
        usageLogs: [...prev.usageLogs, logEntry],
        chats: prev.chats.map(c => c.id === targetChat.id ? { ...c, modelId: actualModelId, messages: c.messages.map(m => m.id === assistantMsgId ? { ...m, modelId: actualModelId } : m) } : c),
      }));
    } catch (err) {
      const message = controller.signal.aborted ? 'دریافت پاسخ متوقف شد.' : err instanceof Error ? err.message : 'خطا در دریافت پاسخ.';
      setState((prev) => ({
        ...prev,
        chats: prev.chats.map((c) =>
          c.id === targetChat.id
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, content: [accumulated, message].filter(Boolean).join('\n\n'), error: true }
                    : m,
                ),
              }
            : c,
        ),
      }));
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleSendMessage = (text: string, attachments: ChatAttachment[]) => {
    const userMsg: ChatMessage = {
      id: createId('msg'),
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
      attachments: attachments.length > 0 ? attachments : undefined,
    };

    if (activeChat) {
      const resolvedModelId = activeChat.autoModel
        ? selectModelForPrompt(text, attachments).modelId
        : activeChat.modelId;
      const nextMessages = [...activeChat.messages, userMsg];
      const updatedChat: ChatSession = {
        ...activeChat,
        modelId: resolvedModelId,
        messages: nextMessages,
        updatedAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        chats: prev.chats.map((c) => (c.id === activeChat.id ? updatedChat : c)),
      }));
      void streamAssistantResponse(updatedChat, nextMessages);
    } else {
      const resolvedModelId = draftConfig.autoModel
        ? selectModelForPrompt(text, attachments).modelId
        : draftConfig.modelId;
      const derivedTitle = text
        .replace(/\n+/g, ' ')
        .trim()
        .slice(0, 52) || 'گفت‌وگوی مقاله جدید';
      const newChat: ChatSession = {
        id: createId('chat'),
        title: derivedTitle,
        ...draftConfig,
        modelId: resolvedModelId,
        autoModel: Boolean(draftConfig.autoModel),
        messages: [userMsg],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        chats: [newChat, ...prev.chats],
        activeChatId: newChat.id,
      }));
      void streamAssistantResponse(newChat, [userMsg]);
    }
  };

  const handleRegenerateLast = () => {
    if (!activeChat || isStreaming) return;
    const msgs = [...activeChat.messages];
    if (msgs.length > 0 && msgs[msgs.length - 1].role === 'assistant') {
      msgs.pop();
    }
    if (msgs.length === 0) return;
    void streamAssistantResponse(activeChat, msgs);
  };

  const handlePrintPdf = (title: string, content: string) => {
    setPrintPayload({
      title,
      content,
      journalName: activeJournal?.name,
    });
    setTimeout(() => {
      window.print();
    }, 120);
  };

  // CRUD handlers
  const handleSaveJournal = (journal: JournalProfile) => {
    setState((prev) => {
      const exists = prev.journals.some((j) => j.id === journal.id);
      return {
        ...prev,
        journals: exists
          ? prev.journals.map((j) => (j.id === journal.id ? journal : j))
          : [journal, ...prev.journals],
      };
    });
  };

  const handleSaveFormat = (format: ArticleFormatProfile) => {
    setState((prev) => ({ ...prev, formats: [format, ...prev.formats] }));
  };

  const handleSaveLevel = (level: AcademicLevelProfile) => {
    setState((prev) => ({ ...prev, levels: [level, ...prev.levels] }));
  };

  const handleSaveArticleType = (type: ArticleTypeProfile) => {
    setState((prev) => ({ ...prev, articleTypes: [type, ...prev.articleTypes] }));
  };

  const handleSaveSkill = (skill: SkillFile) => {
    setState((prev) => {
      const exists = prev.skills.some((s) => s.id === skill.id);
      return {
        ...prev,
        skills: exists
          ? prev.skills.map((s) => (s.id === skill.id ? skill : s))
          : [skill, ...prev.skills],
      };
    });
  };

  const handleToggleSkill = (skillId: string) => {
    setState((prev) => ({
      ...prev,
      skills: prev.skills.map((s) =>
        s.id === skillId ? { ...s, enabled: !s.enabled } : s,
      ),
    }));
  };

  const handleAddLibrary = (lib: Library) => {
    setState((prev) => ({ ...prev, libraries: [lib, ...prev.libraries] }));
  };

  const handleAddCategory = (libraryId: string, catName: string) => {
    setState((prev) => ({
      ...prev,
      libraries: prev.libraries.map((lib) =>
        lib.id === libraryId
          ? {
              ...lib,
              categories: [...lib.categories, { id: createId('cat'), name: catName }],
            }
          : lib,
      ),
    }));
  };

  const handleDeleteCategory = (libraryId: string, categoryId: string) => {
    setState((prev) => ({
      ...prev,
      chats: prev.chats.map(c => c.libraryId === libraryId && c.categoryId === categoryId ? { ...c, categoryId: undefined } : c),
      libraries: prev.libraries.map((lib) =>
        lib.id === libraryId
          ? {
              ...lib,
              categories: lib.categories.filter((c) => c.id !== categoryId),
            }
          : lib,
      ),
    }));
  };

  return (
    <>
      <div className="fixed left-3 top-2 z-50 flex gap-2 rounded-lg bg-white p-2 text-xs text-[#5B21B6]">
        <span role="status">{saveStatus}</span>
        <button disabled={leaving || isStreaming} onClick={()=>void leave()}>خروج از حساب</button>
      </div>
      {saveError && <div role="alert" className="relative z-50 bg-amber-50 p-4">
        {saveError.message}
        <button className="mx-2" onClick={()=>downloadWorkspace(state)}>دانلود تغییرات محلی</button>
        {saveError.status === 409
          ? <button onClick={()=>void onReload()}>بارگیری نسخه سرور</button>
          : <button onClick={()=>setRetry(n=>n+1)}>تلاش دوباره</button>}
        {saveError.status === 401 && <button className="mx-2" onClick={()=>location.reload()}>ورود مجدد</button>}
      </div>}
      {/* Main interactive app (hidden while printing PDF) */}
      <div className="no-print flex h-screen w-full overflow-hidden bg-[#FAF9FD] text-[#171522] dark:bg-[#111018] dark:text-[#F1EFF8]">
        {/* Right RTL Sidebar */}
        {!sidebarCollapsedDesktop && (
          <Sidebar
            open={sidebarOpenMobile}
            onCloseMobile={() => setSidebarOpenMobile(false)}
            onCollapseDesktop={() => setSidebarCollapsedDesktop(true)}
            view={view}
            onSelectView={(v) => {
              setView(v);
              if (v !== 'chat') setDraftMessageId(null);
            }}
            chats={state.chats}
            activeChatId={state.activeChatId}
            libraries={state.libraries}
            activeLibraryFilter={activeLibraryFilter}
            onSelectLibraryFilter={setActiveLibraryFilter}
            onNewChat={handleNewChat}
            onSelectChat={(id) => {
              setView('chat');
              setState((prev) => ({ ...prev, activeChatId: id }));
              setDraftMessageId(null);
            }}
            onRenameChat={(id, newTitle) =>
              setState((prev) => ({
                ...prev,
                chats: prev.chats.map((c) =>
                  c.id === id ? { ...c, title: newTitle } : c,
                ),
              }))
            }
            onDeleteChat={(id) =>
              setState((prev) => ({
                ...prev,
                chats: prev.chats.filter((c) => c.id !== id),
                activeChatId: prev.activeChatId === id ? null : prev.activeChatId,
              }))
            }
            serverUsage={serverUsage}
            usageLogs={state.usageLogs}
            usageSettings={state.usageSettings}
            theme={state.theme}
            onToggleTheme={() =>
              setState((prev) => ({
                ...prev,
                theme: prev.theme === 'light' ? 'dark' : 'light',
              }))
            }
          />
        )}

        {/* Mobile-only sidebar drawer if desktop collapsed */}
        {sidebarCollapsedDesktop && sidebarOpenMobile && (
          <Sidebar
            open={sidebarOpenMobile}
            onCloseMobile={() => setSidebarOpenMobile(false)}
            onCollapseDesktop={() => setSidebarCollapsedDesktop(false)}
            view={view}
            onSelectView={setView}
            chats={state.chats}
            activeChatId={state.activeChatId}
            libraries={state.libraries}
            activeLibraryFilter={activeLibraryFilter}
            onSelectLibraryFilter={setActiveLibraryFilter}
            onNewChat={handleNewChat}
            onSelectChat={(id) => { setView('chat'); setDraftMessageId(null); setState(prev => ({ ...prev, activeChatId: id })); }}
            onRenameChat={(id, newTitle) =>
              setState((prev) => ({
                ...prev,
                chats: prev.chats.map((c) =>
                  c.id === id ? { ...c, title: newTitle } : c,
                ),
              }))
            }
            onDeleteChat={(id) =>
              setState((prev) => ({
                ...prev,
                chats: prev.chats.filter((c) => c.id !== id),
                activeChatId: prev.activeChatId === id ? null : prev.activeChatId,
              }))
            }
            serverUsage={serverUsage}
            usageLogs={state.usageLogs}
            usageSettings={state.usageSettings}
            theme={state.theme}
            onToggleTheme={() =>
              setState((prev) => ({
                ...prev,
                theme: prev.theme === 'light' ? 'dark' : 'light',
              }))
            }
          />
        )}

        {/* Main Content Viewport */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Minimal single-line top bar */}
          <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-[#ECE7F4] bg-[#FAF9FD]/90 px-3 sm:px-5 dark:border-[#231F32] dark:bg-[#111018]/90">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setSidebarOpenMobile(true)}
                aria-label="باز کردن منو"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#554E6A] hover:bg-[#EFEBF8] lg:hidden dark:text-[#ACA5C0] dark:hover:bg-[#221E32]"
              >
                <Menu className="h-4.5 w-4.5" />
              </button>
              {sidebarCollapsedDesktop && (
                <button
                  type="button"
                  onClick={() => setSidebarCollapsedDesktop(false)}
                  aria-label="نمایش نوار کناری"
                  className="hidden h-8 w-8 items-center justify-center rounded-lg text-[#554E6A] hover:bg-[#EFEBF8] lg:flex dark:text-[#ACA5C0] dark:hover:bg-[#221E32]"
                >
                  <PanelRightOpen className="h-4 w-4" />
                </button>
              )}
              <div className="flex min-w-0 items-center gap-2">
                {sidebarCollapsedDesktop && <BrandAvatar size="xs" />}
                <span className="truncate text-[14px] font-semibold text-[#1E192D] dark:text-[#F0EDF8]">
                  {view === 'chat'
                    ? activeChat?.title || 'گفت‌وگوی جدید'
                    : view === 'libraries'
                      ? 'کتابخانه‌ها'
                      : view === 'journals'
                        ? 'مجلات و قالب‌ها'
                        : view === 'skills'
                          ? 'مهارت‌ها (.md)'
                          : view === 'citations'
                            ? 'ابزارهای تحلیل و ارزیابی'
                            : 'مصرف روزانه'}
                </span>
              </div>
            </div>

            {view === 'chat' && activeChat && (
              <button
                type="button"
                onClick={() => handleNewChat()}
                className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12.5px] font-medium text-[#5B21B6] hover:bg-[#F2ECFD] whitespace-nowrap dark:text-[#C4B5FD] dark:hover:bg-[#251D3D]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>جدید</span>
              </button>
            )}
          </header>

          {/* Active workspace view */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <main className="min-w-0 flex-1 overflow-y-auto">
              {view === 'chat' && (
                <ChatView
                  chat={activeChat}
                  draftConfig={draftConfig}
                  onUpdateConfig={handleUpdateConfig}
                  libraries={state.libraries}
                  journals={state.journals}
                  formats={state.formats}
                  levels={state.levels}
                  articleTypes={state.articleTypes}
                  skills={state.skills}
                  onToggleSkill={handleToggleSkill}
                  isStreaming={isStreaming}
                  onSendMessage={handleSendMessage}
                  onStopStreaming={() => abortRef.current?.abort()}
                  onRegenerateLast={handleRegenerateLast}
                  onOpenArtifact={setDraftMessageId}
                  onPrintPdf={handlePrintPdf}
                  onNavigateView={(target) => setView(target)}
                />
              )}

              {view === 'libraries' && (
                <LibrariesView
                  libraries={state.libraries}
                  chats={state.chats}
                  journals={state.journals}
                  formats={state.formats}
                  levels={state.levels}
                  onAddLibrary={handleAddLibrary}
                  onDeleteLibrary={(id) =>
                    setState((prev) => ({
                      ...prev,
                      libraries: prev.libraries.filter((l) => l.id !== id),
                      chats: prev.chats.map((c) =>
                        c.libraryId === id
                          ? { ...c, libraryId: undefined, categoryId: undefined }
                          : c,
                      ),
                    }))
                  }
                  onAddCategory={handleAddCategory}
                  onDeleteCategory={handleDeleteCategory}
                  onStartChatInLibrary={(libId, catId) => handleNewChat(libId, catId)}
                  onOpenChat={(chatId) => {
                    setState((prev) => ({ ...prev, activeChatId: chatId }));
                    setView('chat');
                  }}
                />
              )}

              {view === 'journals' && (
                <JournalsView
                  journals={state.journals}
                  formats={state.formats}
                  levels={state.levels}
                  articleTypes={state.articleTypes}
                  onSaveJournal={handleSaveJournal}
                  onDeleteJournal={(id) =>
                    setState((prev) => ({
                      ...prev,
                      journals: prev.journals.filter((j) => j.id !== id),
                    }))
                  }
                  onSaveFormat={handleSaveFormat}
                  onDeleteFormat={(id) =>
                    setState((prev) => ({
                      ...prev,
                      formats: prev.formats.filter((f) => f.id !== id),
                    }))
                  }
                  onSaveLevel={handleSaveLevel}
                  onDeleteLevel={(id) =>
                    setState((prev) => ({
                      ...prev,
                      levels: prev.levels.filter((l) => l.id !== id),
                    }))
                  }
                  onSaveArticleType={handleSaveArticleType}
                  onDeleteArticleType={(id) =>
                    setState((prev) => ({
                      ...prev,
                      articleTypes: prev.articleTypes.filter((t) => t.id !== id),
                    }))
                  }
                  onUseJournalInChat={(journalId) => {
                    setDraftConfig((prev) => ({ ...prev, journalId }));
                    setState((prev) => ({ ...prev, activeChatId: null }));
                    setView('chat');
                  }}
                  onUseModelInChat={(modelId) => {
                    setDraftConfig((prev) => ({ ...prev, modelId, autoModel: false }));
                    setState((prev) => ({ ...prev, activeChatId: null }));
                    setView('chat');
                  }}
                  onUseAutoModelInChat={() => {
                    setDraftConfig((prev) => ({ ...prev, autoModel: true }));
                    setState((prev) => ({ ...prev, activeChatId: null }));
                    setView('chat');
                  }}
                />
              )}

              {view === 'skills' && (
                <SkillsView
                  skills={state.skills}
                  onSaveSkill={handleSaveSkill}
                  onToggleSkill={handleToggleSkill}
                  onDeleteSkill={(id) =>
                    setState((prev) => ({
                      ...prev,
                      skills: prev.skills.filter((s) => s.id !== id),
                    }))
                  }
                />
              )}

              {view === 'citations' && (
                <AnalysisToolsView
                  mode="full"
                  activeJournal={activeJournal}
                  journals={state.journals}
                  onPullFromActiveDraft={() => {
                    if (draft.content.trim()) return draft.content;
                    const lastAssistant = [...(activeChat?.messages || [])]
                      .reverse()
                      .find((m) => m.role === 'assistant' && !m.error);
                    return lastAssistant?.draft?.content ?? lastAssistant?.content ?? '';
                  }}
                />
              )}

              {view === 'usage' && (
                <UsageView
                  report={serverUsage}
                  error={usageError}
                  onRefresh={refreshUsage}
                  usageSettings={state.usageSettings}
                  onUpdateSettings={(usageSettings: UsageSettings) =>
                    setState((prev) => ({ ...prev, usageSettings }))
                  }
                />
              )}
            </main>

            {view === 'chat' && (
              <ArtifactDrawer
                open={!!draftMessage}
                title={draft.title}
                content={draft.content}
                onChangeTitle={(title) => editDraft({ title })}
                onChangeContent={(content) => editDraft({ content })}
                onClose={() => setDraftMessageId(null)}
                onPrintPdf={handlePrintPdf}
                journal={activeJournal}
                journals={state.journals}
                articleType={activeArticleType}
              />
            )}
          </div>
        </div>
      </div>

      {/* Dedicated clean RTL print portal for PDF export */}
      <div className="print-only px-2 py-4" dir="rtl">
        {printPayload && (
          <article className="article-prose mx-auto max-w-[720px]">
            {printPayload.journalName && (
              <p className="mb-3 text-[12px] font-medium text-[#5B21B6]">
                {printPayload.journalName} · {printPayload.title}
              </p>
            )}
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {printPayload.content}
            </ReactMarkdown>
          </article>
        )}
      </div>
    </>
  );
}
