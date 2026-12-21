import type { ChatAttachment } from '../types';

// A local decision tree: routing itself never calls an API.
export function selectModelForPrompt(text: string, attachments: ChatAttachment[] = []) {
  const prompt = text.toLocaleLowerCase('fa-IR');
  const hasImage = attachments.some(a => a.kind === 'image');
  if (hasImage && (/چندوجهی|تحلیل داده|نمودار|جدول|سنگین/.test(prompt) || attachments.length > 1))
    return {modelId:'gemini-4-argon',reason:'تحلیل چندوجهی یا سنگین تصویر و داده'};
  if (hasImage) return {modelId:'claude-haiku-5-5',reason:'پیوست تصویری با مدل دارای ورودی تصویر'};
  if (/داوری مقاله|نقد عمیق|استدلال پیچیده|peer.?review/.test(prompt))
    return {modelId:'gpt-6.3-astra',reason:'داوری و تحلیل استدلال پیچیده'};
  if (/نگارش (?:علمی )?بسیار دقیق|نگارش تخصصی عمیق|متن علمی عمیق/.test(prompt))
    return {modelId:'claude-opus-5-5',reason:'نگارش تخصصی عمیق'};
  if (/استدلال منطقی|ساختاردهی مقاله|ساختار مقاله/.test(prompt))
    return {modelId:'gpt-6.2-sol',reason:'استدلال و ساختاردهی'};
  if (/بازنویسی|اصلاح لحن|سبک علمی|rewrite|tone/.test(prompt))
    return {modelId:'claude-sonnet-5-5',reason:'بازنویسی و اصلاح لحن'};
  if (/پردازش سنگین|تحلیل حجیم با هزینه|deepseek pro/.test(prompt))
    return {modelId:'deepseek-v4-pro',reason:'پردازش سنگین با هزینه کنترل‌شده'};
  if (/پیش‌نویس|نگارش بخش|تدوین بخش|draft/.test(prompt) || prompt.length > 5000)
    return {modelId:'gpt-6.1-terra',reason:'نگارش بخش‌ها و متن بلند'};
  if (/اصلاح گرامر|غلط(?:‌| )?گیری|ویراستاری سریع|grammar/.test(prompt))
    return {modelId:'gpt-6-luna',reason:'ویراستاری سریع'};
  if (/خلاصه|نکات کلیدی|استخراج نکات|summari[sz]/.test(prompt))
    return {modelId:'claude-haiku-5-5',reason:'خلاصه‌سازی و استخراج'};
  if (/gpt.flash|gpt nano/i.test(prompt)) return {modelId:'gpt-5.4-nano',reason:'پردازش پایهٔ سریع با GPT Nano'};
  if (/پردازش سریع و حجیم|کارهای حجیم سریع|gemini.flash/.test(prompt))
    return {modelId:'gemini-3.5-flash-lite',reason:'پردازش پایهٔ سریع'};
  return {modelId:'gapgpt/deepseek-v4.1-flash',reason:'چت معمولی با مدل اقتصادی'};
}
