import { useState } from 'react';
import type { ServerUsage, UsageSettings } from '../types';
import { AI_MODELS } from '../data/defaults';
import { computeUsageStats, formatPersianNumber } from '../utils/articleLogic';
import { PowerMeter } from './ModelClassificationTable';

interface UsageViewProps {
  report: ServerUsage | null;
  error: string;
  onRefresh: () => void;
  usageSettings: UsageSettings;
  onUpdateSettings: (settings: UsageSettings) => void;
}

export function UsageView({
  report,
  error,
  onRefresh,
  usageSettings,
  onUpdateSettings,
}: UsageViewProps) {
  const [editingLimits, setEditingLimits] = useState(false);
  const [tokenLimitInput, setTokenLimitInput] = useState(
    String(usageSettings.dailyTokenLimit),
  );
  const [msgLimitInput, setMsgLimitInput] = useState(
    String(usageSettings.dailyMessageLimit),
  );
  const [showAllModels, setShowAllModels] = useState(false);

  const usageLogs = (report?.recent ?? []).map(entry => ({
    ...entry, modelId:entry.model, chatTitle:entry.status === 'rejected' ? 'ردشده بدون هزینه' :
      entry.status === 'reserved' || entry.status === 'uncertain' ? 'رزرو محافظه‌کارانه' : entry.estimated ? 'مصرف تخمینی' : 'مصرف اعلام‌شدهٔ سرویس'
  }));
  const byModel = Object.fromEntries((report?.models ?? []).map(m => [m.model, m]));
  const last7Days = Array.from({length:7}, (_,i) => {
    const date = new Date(report?.day ?? new Date().toISOString().slice(0,10));
    date.setUTCDate(date.getUTCDate() - 6 + i);
    const dateKey = date.toISOString().slice(0,10);
    return {dateKey,label:date.toLocaleDateString('fa-IR',{weekday:'short',timeZone:'UTC'}),
      tokens:report?.days.find(day => day.day === dateKey)?.tokens ?? 0};
  });
  const stats = {todayTokens:report?.tokens ?? 0,todayMessages:report?.requests ?? 0,
    totalTokens:report?.tokens ?? 0, byModel, last7Days};
  const tokenCap = report?.limits.dailyTokenLimit ?? 0;
  const messageCap = report?.limits.dailyMessageLimit ?? 0;
  const hasTokenLimit = !!report;
  const hasMsgLimit = !!report;
  const tokenPct = tokenCap ? Math.min(100, Math.round(stats.todayTokens / tokenCap * 100)) : 0;
  const msgPct = messageCap ? Math.min(100, Math.round(stats.todayMessages / messageCap * 100)) : 0;
  const maxDayTokens = Math.max(1,...last7Days.map(d=>d.tokens));

  const saveLimits = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      dailyTokenLimit: Math.max(0, Number(tokenLimitInput) || 0),
      dailyMessageLimit: Math.max(0, Number(msgLimitInput) || 0),
    });
    setEditingLimits(false);
  };

  return (
    <div className="mx-auto max-w-[1040px] px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-bold text-[#1A1626] dark:text-[#F4F2FA]">
          مصرف روزانه (Usage)
        </h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTokenLimitInput(
                usageSettings.dailyTokenLimit > 0 ? String(usageSettings.dailyTokenLimit) : '',
              );
              setMsgLimitInput(
                usageSettings.dailyMessageLimit > 0 ? String(usageSettings.dailyMessageLimit) : '',
              );
              setEditingLimits((v) => !v);
            }}
            className="rounded-xl border border-[#DAD4E8] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#3C3552] hover:border-[#C4B5FD] dark:border-[#322C47] dark:bg-[#191625] dark:text-[#DFDBF0]"
          >
            تنظیم سقف روزانه
          </button>
          <button type="button" onClick={onRefresh} className="text-sm text-purple-700">به‌روزرسانی مصرف</button>
        </div>
      </div>

      {error && <p role="alert" className="mb-3 text-rose-600">{error}</p>}
      {!report && !error && <p role="status">در حال بارگیری گزارش سرور…</p>}
      {report && <p className="mb-4 text-sm text-[#736B88] dark:text-[#ACA5C0]">
        سقف مدیر: {formatPersianNumber(report.adminLimits.dailyTokenLimit)} توکن و {formatPersianNumber(report.adminLimits.dailyMessageLimit)} درخواست.
        باقی‌مانده: {formatPersianNumber(report.remainingTokens)} توکن و {formatPersianNumber(report.remainingRequests)} درخواست.
        بازنشانی روزانه ساعت ۰۰:۰۰ UTC است. مصرف نمایش‌داده‌شده شامل رزرو درخواست‌های در حال اجرا یا قطع‌شده است.
        {tokenPct >= 80 && <strong className="block text-amber-700">مصرف به سقف روزانه نزدیک شده است.</strong>}
      </p>}
      {report && (report.remainingTokens === 0 || report.remainingRequests === 0) &&
        <p role="alert" className="mb-4 text-amber-700">سهمیه روزانهٔ حساب تکمیل شده است.</p>}
      {editingLimits && (
        <form
          onSubmit={saveLimits}
          className="mb-6 grid grid-cols-1 gap-4 rounded-2xl border border-[#E4DFEF] bg-white p-5 sm:grid-cols-3 dark:border-[#2C273F] dark:bg-[#181524]"
        >
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
              سقف توکن روزانه
            </label>
            <input
              type="number"
              min={0}
              max={report?.adminLimits.dailyTokenLimit}
              step={1}
              value={tokenLimitInput}
              onChange={(e) => setTokenLimitInput(e.target.value)}
              placeholder="پیش‌فرض سرور"
              className="w-full rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] tabular-nums focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[#554E6A] dark:text-[#B9B2CE]">
              سقف پیام روزانه
            </label>
            <input
              type="number"
              min={0}
              max={report?.adminLimits.dailyMessageLimit}
              step={1}
              value={msgLimitInput}
              onChange={(e) => setMsgLimitInput(e.target.value)}
              placeholder="پیش‌فرض سرور"
              className="w-full rounded-lg border border-[#DBD5E9] bg-transparent px-3 py-2 text-[13px] tabular-nums focus:border-[#7C3AED] focus:outline-none dark:border-[#322C47]"
            />
          </div>
          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="rounded-lg bg-[#6D28D9] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#5B21B6]"
            >
              ذخیره
            </button>
            <button
              type="button"
              onClick={() => setEditingLimits(false)}
              className="rounded-lg px-3 py-2 text-[13px] text-[#5C5570]"
            >
              انصراف
            </button>
          </div>
        </form>
      )}

      <p className="mb-3 text-xs text-[#736B88]">عدد صفر در تنظیم شخصی، سقف تعیین‌شده توسط مدیر را اعمال می‌کند. گزارش سرور با پاک‌کردن گفتگوها تغییر نمی‌کند.</p>

      {/* Quota progress cards */}
      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[#E5E0F0] bg-white p-5 dark:border-[#2C273F] dark:bg-[#181524]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[13.5px] font-semibold text-[#2E2742] dark:text-[#E7E3F3]">
              سهمیه توکن امروز
            </span>
            <span className="font-mono text-[13px] font-semibold text-[#6D28D9] tabular-nums dark:text-[#C4B5FD]">
              {hasTokenLimit ? `${formatPersianNumber(tokenPct)}٪` : '—'}
            </span>
          </div>
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#EFEBF8] dark:bg-[#29233C]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                hasTokenLimit && tokenPct >= 90 ? 'bg-amber-500' : 'bg-[#6D28D9] dark:bg-[#8B5CF6]'
              }`}
              style={{ width: `${tokenPct}%` }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[12px] text-[#736B88] tabular-nums dark:text-[#9D95B4]">
            <span>{formatPersianNumber(stats.todayTokens)} توکن مصرف‌شده</span>
            <span>
              {hasTokenLimit
                ? `سقف: ${formatPersianNumber(tokenCap)}`
                : 'سقف پیش‌فرض سرور'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E5E0F0] bg-white p-5 dark:border-[#2C273F] dark:bg-[#181524]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[13.5px] font-semibold text-[#2E2742] dark:text-[#E7E3F3]">
              تعداد درخواست‌های امروز
            </span>
            <span className="font-mono text-[13px] font-semibold text-[#6D28D9] tabular-nums dark:text-[#C4B5FD]">
              {hasMsgLimit ? `${formatPersianNumber(msgPct)}٪` : '—'}
            </span>
          </div>
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#EFEBF8] dark:bg-[#29233C]">
            <div
              className="h-full rounded-full bg-[#6D28D9] transition-all duration-300 dark:bg-[#8B5CF6]"
              style={{ width: `${msgPct}%` }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[12px] text-[#736B88] tabular-nums dark:text-[#9D95B4]">
            <span>{formatPersianNumber(stats.todayMessages)} پیام</span>
            <span>
              {hasMsgLimit
                ? `سقف: ${formatPersianNumber(messageCap)}`
                : 'سقف پیش‌فرض سرور'}
            </span>
          </div>
        </div>
      </div>

      {/* 7-day bar chart + breakdown */}
      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E5E0F0] bg-white p-5 lg:col-span-7 dark:border-[#2C273F] dark:bg-[#181524]">
          <h2 className="mb-5 text-[14.5px] font-bold text-[#1A1626] dark:text-[#F4F2FA]">
            روند مصرف ۷ روز گذشته
          </h2>
          <div className="flex h-44 items-end justify-between gap-2.5">
            {stats.last7Days.map((day) => {
              const heightPct = day.tokens > 0 ? Math.max(8, Math.round((day.tokens / maxDayTokens) * 100)) : 2;
              return (
                <div
                  key={day.dateKey}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-2"
                >
                  <span className="text-[10.5px] text-[#7A7290] tabular-nums">
                    {day.tokens > 0 ? formatPersianNumber(day.tokens) : '۰'}
                  </span>
                  <div className="flex h-28 w-full max-w-[40px] items-end rounded-lg bg-[#F5F2FB] p-0.5 dark:bg-[#231F33]">
                    <div
                      className="w-full rounded-md bg-[#6D28D9] transition-all duration-300 dark:bg-[#8B5CF6]"
                      style={{ height: `${heightPct}%`, opacity: day.tokens > 0 ? 1 : 0.25 }}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-[#5D5672] whitespace-nowrap dark:text-[#ACA5C0]">
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E5E0F0] bg-white p-5 lg:col-span-5 dark:border-[#2C273F] dark:bg-[#181524]">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-[14.5px] font-bold text-[#1A1626] dark:text-[#F4F2FA]">
              مصرف امروز بر اساس مدل
            </h2>
            <button
              type="button"
              onClick={() => setShowAllModels((v) => !v)}
              className="text-[11.5px] font-medium text-[#6D28D9] hover:underline dark:text-[#C4B5FD]"
            >
              {showAllModels ? 'فقط مدل‌های فعال' : `نمایش همه (${formatPersianNumber(AI_MODELS.length)})`}
            </button>
          </div>
          <div className="space-y-3.5">
            {AI_MODELS.filter(
              (m) => showAllModels || stats.totalTokens === 0 || (stats.byModel[m.id]?.tokens ?? 0) > 0,
            ).map((m) => {
              const entry = stats.byModel[m.id] ?? {tokens:0};
              const share =
                stats.totalTokens > 0
                  ? Math.round((entry.tokens / stats.totalTokens) * 100)
                  : 0;
              return (
                <div key={m.id}>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[12px]">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        dir="ltr"
                        className="truncate font-mono text-[12px] font-semibold text-[#2A243C] dark:text-[#E5E1F2]"
                      >
                        {m.name}
                      </span>
                      <PowerMeter tier={m.powerTier} rank={m.powerRank} compact />
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-[#726A87] tabular-nums dark:text-[#9D95B4]">
                      <span>{formatPersianNumber(entry.tokens)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatPersianNumber(share)}٪</span>
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#7D7592] dark:text-[#928AA8]">
                    {m.intelligenceLevel}
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#EFEBF8] dark:bg-[#29233C]">
                    <div
                      className="h-full rounded-full bg-[#7C3AED]/85 dark:bg-[#A78BFA]"
                      style={{ width: `${share}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recent request log table */}
      <div className="overflow-hidden rounded-2xl border border-[#E5E0F0] bg-white dark:border-[#2C273F] dark:bg-[#181524]">
        <div className="border-b border-[#EFEBF7] px-5 py-3.5 dark:border-[#262236]">
          <h2 className="text-[14.5px] font-bold text-[#1A1626] dark:text-[#F4F2FA]">
            گزارش مصرف اخیر
          </h2>
        </div>
        {usageLogs.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13px] text-[#7A7290]">
            هنوز رکورد مصرفی ثبت نشده است.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-[13px]">
              <thead className="border-b border-[#EFEBF7] bg-[#FAF8FE] text-[12px] text-[#6B6480] dark:border-[#262236] dark:bg-[#1C192A] dark:text-[#9F98B4]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">نوع محاسبه</th>
                  <th className="px-4 py-2.5 font-medium">مدل</th>
                  <th className="px-4 py-2.5 font-medium">ورودی</th>
                  <th className="px-4 py-2.5 font-medium">خروجی</th>
                  <th className="px-4 py-2.5 font-medium">زمان</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1EDF8] tabular-nums dark:divide-[#242034]">
                {[...usageLogs]
                  .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
                  .slice(0, 20)
                  .map((log) => {
                    const modelName =
                      AI_MODELS.find((m) => m.id === log.modelId)?.name || log.modelId;
                    const dt = new Date(log.timestamp);
                    const dateStr = `${dt.toLocaleDateString('fa-IR')} · ${dt.toLocaleTimeString('fa-IR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`;
                    return (
                      <tr
                        key={log.id}
                        className="hover:bg-[#FAF8FE] dark:hover:bg-[#1E1A2E]"
                      >
                        <td className="max-w-[260px] truncate px-4 py-2.5 font-medium text-[#221D32] dark:text-[#ECEAF5]">
                          {log.chatTitle}
                        </td>
                        <td className="px-4 py-2.5 text-[#5D5672] whitespace-nowrap dark:text-[#B9B2CE]">
                          {modelName}
                        </td>
                        <td className="px-4 py-2.5 text-[#5D5672] dark:text-[#B9B2CE]">
                          {formatPersianNumber(log.inputTokens)}
                        </td>
                        <td className="px-4 py-2.5 text-[#5D5672] dark:text-[#B9B2CE]">
                          {formatPersianNumber(log.outputTokens)}
                        </td>
                        <td className="px-4 py-2.5 text-[12px] text-[#7D7592] whitespace-nowrap dark:text-[#968FAB]">
                          {dateStr}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
