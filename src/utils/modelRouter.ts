import type { ChatAttachment } from '../types';
export function selectModelForPrompt(text: string, attachments: ChatAttachment[] = []) {
  if (attachments.some(a => a.kind === 'image')) return { modelId: 'claude-haiku-5-5', reason: 'تحلیل تصویر با مدل تصویری' };
  const complex = text.length > 5000 || /تحلیل عمیق|استدلال پیچیده|مقاله کامل/.test(text);
  return { modelId: complex ? 'gpt-5.6-terra' : 'gapgpt/deepseek-v4.1-flash', reason: complex ? 'متن یا کار پیچیده' : 'درخواست معمولی با هزینه کمتر' };
}
