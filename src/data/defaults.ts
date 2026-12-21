import type { AIModelConfig, PowerTier } from '../types';
export const AVATAR_URL = '/src/assets/images/dove_olive_avatar_1797838464951.jpg';
export const DEFAULT_MODEL_ID = 'gapgpt/deepseek-v4.1-flash';
const model = (id: string, name: string, use: string, tier: PowerTier, rank: 1 | 2 | 3 | 4 | 5): AIModelConfig => ({ id, apiModel: id, name, coreUseCase: use, intelligenceLevel: tier, powerTier: tier, powerRank: rank, quotaMultiplier: rank });
export const AI_MODELS: AIModelConfig[] = [
  model('gapgpt/deepseek-v4.1-flash','DeepSeek V4.1 Flash','چت و پیش‌نویس اقتصادی','سبک',2),
  model('gpt-5.6-luna','GPT-5.6 Luna','کارهای کوتاه و سریع','سبک',2),
  model('claude-haiku-5-5','Claude Haiku 5.5','ویرایش و خلاصه‌سازی','متوسط',3),
  model('gpt-5.6-terra','GPT-5.6 Terra','نگارش و تحلیل متعادل','خوب',4),
  model('claude-sonnet-5-5','Claude Sonnet 5.5','نگارش دقیق','خوب',4),
  model('deepseek-v4-pro','DeepSeek V4 Pro','تحلیل پیچیده','خوب',4),
  model('gemini-2.5-pro','Gemini 2.5 Pro','متن بلند','خوب',4),
  model('gpt-5.6-sol','GPT-5.6 Sol','استدلال پیشرفته','عالی',5),
];
export const POWER_TIERS: PowerTier[] = ['کم','سبک','متوسط','خوب','عالی'];
export const getModelConfig = (id?: string) => AI_MODELS.find(m => m.id === id) || AI_MODELS[0];
