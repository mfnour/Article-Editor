import { DEFAULT_SKILLS } from '../data/skills';
import { useRef, useState } from 'react';
import {
  Download,
  FileCode2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type { SkillFile } from '../types';
import { buildUnifiedSkillsMarkdown, createId, sanitizeFilename } from '../utils/articleLogic';

interface SkillsViewProps {
  skills: SkillFile[];
  onSaveSkill: (skill: SkillFile) => void;
  onToggleSkill: (skillId: string) => void;
  onDeleteSkill: (skillId: string) => void;
}

export function SkillsView({
  skills,
  onSaveSkill,
  onToggleSkill,
  onDeleteSkill,
}: SkillsViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(skills[0]?.id ?? null);
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [newFilename, setNewFilename] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newEnabled, setNewEnabled] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const selected = skills.find((s) => s.id === selectedId) || skills[0] || null;

  const downloadMarkdown = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.endsWith('.md') ? filename : `${filename}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleUploadMd = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError('');
    const errors: string[] = [];
    for (const file of Array.from(files)) {
      try {
        if (!/\.(md|markdown|txt)$/i.test(file.name)) throw Error('فرمت مجاز: md، markdown یا txt');
        if (file.size > 200 * 1024) throw Error('سقف هر فایل ۲۰۰ کیلوبایت است.');
        const text = await file.text();
        if (!text.trim()) throw Error('فایل خالی است.');
        const baseName = file.name.replace(/\.(md|markdown|txt)$/i, '');
        const item: SkillFile = {id:createId('skill'),name:baseName,
          filename:`${sanitizeFilename(baseName) || 'skill'}.md`,summary:'بارگذاری‌شده از فایل محلی',
          content:text,enabled:false,updatedAt:new Date().toISOString()};
        onSaveSkill(item); setSelectedId(item.id);
      } catch (error) { errors.push(`${file.name}: ${error instanceof Error ? error.message : 'خواندن فایل ناموفق بود.'}`); }
    }
    setUploadError(errors.join(' — '));
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newContent.trim()) return;
    const fname = newFilename.trim()
      ? sanitizeFilename(newFilename.trim(), 'custom-skill.md')
      : `${sanitizeFilename(newName.trim(), 'skill')}.md`;
    const item: SkillFile = {
      id: createId('skill'),
      name: newName.trim(),
      filename: fname.endsWith('.md') ? fname : `${fname}.md`,
      summary: newSummary.trim(),
      content: newContent.trim(),
      enabled: newEnabled,
      updatedAt: new Date().toISOString(),
    };
    onSaveSkill(item);
    setSelectedId(item.id);
    setNewName('');
    setNewFilename('');
    setNewSummary('');
    setNewContent('');
    setNewEnabled(false);
    setShowNew(false);
  };

  return (
    <div className="mx-auto max-w-[1080px] px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-bold text-[#1A1626] dark:text-[#F4F2FA]">
          مهارت‌ها و فایل‌های دستورالعمل (.md)
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".md,.markdown,.txt"
            multiple
            onChange={(e) => void handleUploadMd(e.target.files)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DAD4E8] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#3C3552] hover:border-[#C4B5FD] hover:text-[#5B21B6] dark:border-[#322C47] dark:bg-[#191625] dark:text-[#DFDBF0]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>آپلود .md</span>
          </button>
          <button
            type="button"
            disabled={skills.length === 0}
            onClick={() =>
              downloadMarkdown('agent-skills-pack.md', buildUnifiedSkillsMarkdown(skills))
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DAD4E8] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#3C3552] hover:border-[#C4B5FD] hover:text-[#5B21B6] disabled:opacity-50 dark:border-[#322C47] dark:bg-[#191625] dark:text-[#DFDBF0]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>خروجی بسته مهارت‌ها</span>
          </button>
          <button
            type="button"
            onClick={() => setShowNew((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#5B21B6] dark:bg-[#7C3AED]"
          >
            <Plus className="h-4 w-4" />
            <span>افزودن مهارت</span>
          </button>
        </div>
      </div>

      <p className="mb-4 text-sm leading-7 text-[#736B88] dark:text-[#B9B2CE]">مهارت، دستورالعملی برای نحوه پاسخ مدل انتخاب‌شده است. فقط مهارت‌های روشن همراه پیام بعدی ارسال می‌شوند و ممکن است مصرف توکن را افزایش دهند. مهارت‌های آماده و فایل‌های واردشده ابتدا خاموش‌اند؛ روی نام هر مهارت بزنید تا متن آن را ببینید و ویرایش کنید. فعال: {skills.filter(s => s.enabled).length} از {skills.length}</p>
      {uploadError && <p role="alert" className="mb-4 text-rose-600">{uploadError}</p>}
      {showNew && (
        <form
          onSubmit={handleCreate}
          className="mb-6 grid grid-cols-1 gap-3 rounded-2xl border border-[#E4DFEF] bg-white p-5 sm:grid-cols-3 dark:border-[#2C273F] dark:bg-[#181524]"
        >
          <p className="sm:col-span-3 text-sm">۱. نام را بنویسید یا از یک الگو شروع کنید. ۲. دستور دقیق را وارد کنید. ۳. ذخیره کنید و در صورت نیاز روشن کنید.</p>
          <label className="sm:col-span-3">شروع از الگو
            <select defaultValue="" onChange={e => {const template=DEFAULT_SKILLS.find(s=>s.id===e.target.value); if(template){setNewName(template.name);setNewFilename(template.filename);setNewSummary(template.summary);setNewContent(template.content);}}} className="mx-2 rounded-lg border bg-transparent p-2">
              <option value="">مهارت اختصاصی</option>
              {DEFAULT_SKILLS.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <input
            aria-label="نام مهارت"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="نام مهارت *"
            className="rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
          />
          <input
            aria-label="نام فایل اختیاری"
            value={newFilename}
            onChange={(e) => setNewFilename(e.target.value)}
            placeholder="نام فایل (.md)"
            dir="ltr"
            className="rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-left font-mono text-[12.5px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
          />
          <input
            aria-label="خلاصه کاربرد مهارت"
            value={newSummary}
            onChange={(e) => setNewSummary(e.target.value)}
            placeholder="خلاصه کاربرد"
            className="rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
          />
          <label className="sm:col-span-3 text-sm">متن دستورالعمل (الزامی)
            <textarea required value={newContent} onChange={e=>setNewContent(e.target.value)} rows={7} placeholder="مثال: متن را با حفظ اعداد و منابع ویرایش کن؛ ابهام‌ها را جدا گزارش کن." className="mt-2 w-full rounded-lg border bg-transparent p-3 leading-7" />
          </label>
          <label className="sm:col-span-3 text-sm"><input type="checkbox" checked={newEnabled} onChange={e=>setNewEnabled(e.target.checked)} /> پس از ذخیره روشن باشد</label>
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="rounded-lg px-3 py-1.5 text-[13px] text-[#5C5570]"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#6D28D9] px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-[#5B21B6]"
            >
              ذخیره مهارت
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Skills list */}
        <div className="space-y-2.5 lg:col-span-4">
          {skills.length === 0 && (
            <div className="rounded-2xl border border-[#E5E0F0] bg-white px-4 py-8 text-center text-[13px] text-[#736B88] dark:border-[#2C273F] dark:bg-[#181524] dark:text-[#9D95B4]">
              هنوز مهارتی ثبت نشده است.
            </div>
          )}
          {skills.map((skill) => {
            const isSel = selected?.id === skill.id;
            return (
              <div
                key={skill.id}
                className={`rounded-2xl border p-3.5 transition-colors ${
                  isSel
                    ? 'border-[#C4B5FD] bg-[#F5F1FE] dark:border-[#6D28D9] dark:bg-[#231B3A]'
                    : 'border-[#E5E0F0] bg-white hover:border-[#D3C8F2] dark:border-[#2C273F] dark:bg-[#181524]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedId(skill.id)}
                    className="min-w-0 flex-1 text-right focus:outline-none"
                  >
                    <div className="flex items-center gap-1.5">
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#6D28D9] dark:text-[#C4B5FD]" />
                      <span className="truncate text-[13.5px] font-semibold text-[#1A1626] dark:text-[#F4F2FA]">
                        {skill.name}
                      </span>
                    </div>
                    <div
                      dir="ltr"
                      className="mt-0.5 truncate text-right font-mono text-[11px] text-[#7A7290]"
                    >
                      {skill.filename}
                    </div>
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={skill.enabled}
                    aria-label={`${skill.enabled ? 'غیرفعال‌سازی' : 'فعال‌سازی'} مهارت ${skill.name}`}
                    onClick={() => onToggleSkill(skill.id)}
                    className={`relative flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                      skill.enabled ? 'bg-[#6D28D9] dark:bg-[#8B5CF6]' : 'bg-[#D6D0E3] dark:bg-[#35304A]'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        skill.enabled ? '-translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                <p className="mt-2 text-xs">{skill.enabled ? 'روشن · در پیام بعدی اعمال می‌شود' : 'خاموش · به مدل ارسال نمی‌شود'}</p>
                {skill.summary && (
                  <p className="mt-2 text-[12px] text-[#665F7B] dark:text-[#A39CB7]">
                    {skill.summary}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Markdown Editor */}
        <div className="space-y-5 lg:col-span-8">
          {selected && (
            <div className="rounded-2xl border border-[#E5E0F0] bg-white dark:border-[#2C273F] dark:bg-[#181524]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEBF7] px-4 py-3 dark:border-[#262236]">
                <div className="min-w-0">
                  <h2 className="truncate text-[15px] font-bold text-[#1A1626] dark:text-[#F4F2FA]">
                    {selected.name}
                  </h2>
                  <span className="font-mono text-[11.5px] text-[#7A7290]">
                    {selected.filename}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => downloadMarkdown(selected.filename, selected.content)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DDD7EB] px-2.5 py-1.5 text-[12px] text-[#4E4764] hover:border-[#C4B5FD] hover:text-[#5B21B6] dark:border-[#322C47] dark:text-[#CFC9E2]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>دانلود .md</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteSkill(selected.id);
                      setSelectedId(null);
                    }}
                    aria-label={`حذف مهارت ${selected.name}`}
                    className="rounded-lg p-1.5 text-[#7A7390] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <textarea
                rows={13}
                value={selected.content}
                onChange={(e) =>
                  onSaveSkill({
                    ...selected,
                    content: e.target.value,
                    updatedAt: new Date().toISOString(),
                  })
                }
                aria-label="محتوای فایل مهارت Markdown"
                className="w-full resize-y bg-transparent p-4 text-[13.5px] leading-7 text-[#1B1728] focus:outline-none dark:text-[#ECEAF5]"
              />
            </div>
          )}

          <p className="rounded-xl border p-4 text-sm leading-7">تغییر متن مهارت به‌صورت خودکار ذخیره می‌شود. برای نتیجه منسجم، مهارت‌های مرتبط با کار فعلی را روشن کنید. مهارت‌ها نام مدل یا توان آن را تغییر نمی‌دهند؛ انتخاب مدل از تنظیمات چت انجام می‌شود.</p>
        </div>
      </div>
    </div>
  );
}
