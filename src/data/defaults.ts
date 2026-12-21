import type { AIModelConfig, PowerTier } from '../types';

export const AVATAR_URL = '/src/assets/images/dove_olive_avatar_1797838464951.jpg';
export const DEFAULT_MODEL_ID = 'gapgpt/deepseek-v4.1-flash';
const model = (id: string, name: string, use: string, level: string, tier: PowerTier,
  rank: 1 | 2 | 3 | 4 | 5, inputLimit: number, outputLimit: number, vision = false): AIModelConfig => ({
  id, apiModel: id, name, coreUseCase: use, intelligenceLevel: level, powerTier: tier, powerRank: rank,
  quotaMultiplier: rank, inputLimit, outputLimit, vision,
});

// IDs verified against the authenticated GapGPT /v1/models catalog.
export const AI_MODELS: AIModelConfig[] = [
  model('gpt-6.3-astra','GPT-6.3-Astra','تحلیل استدلال‌های پیچیده و داوری مقاله','تحلیل فوق پیشرفته ۴.۰','عالی',5,20000,3200),
  model('claude-opus-5-5','Claude-Opus-5-5','نگارش متون علمی بسیار دقیق و عمیق','نگارش تخصصی ۳.۵','عالی',5,20000,3200,true),
  model('gpt-6.2-sol','GPT-6.2-Sol','استدلال منطقی و ساختاردهی به مقاله','تحلیل پیشرفته ۳.۰','خوب',4,18000,2600),
  model('gemini-4-argon','Gemini-4-Argon','تحلیل داده‌های چندوجهی و سنگین','تحلیل چندجانبه ۳.۰','خوب',4,18000,2600,true),
  model('claude-sonnet-5-5','Claude-Sonnet-5-5','بازنویسی حرفه‌ای و اصلاح لحن','ویرایش پیشرفته ۲.۵','خوب',4,16000,2200,true),
  model('gpt-6.1-terra','GPT-6.1-Terra','تدوین پیش‌نویس و نگارش بخش‌ها','نگارش استاندارد ۲.۰','متوسط',3,16000,2200),
  model('deepseek-v4-pro','DeepSeek-V4-Pro','پردازش سنگین با هزینه کنترل‌شده','تحلیل متوسط ۲.۰','متوسط',3,16000,2200),
  model('gpt-6-luna','GPT-6-Luna','اصلاح گرامری و ویراستاری سریع','ویرایش استاندارد ۱.۵','سبک',2,12000,1400),
  model('claude-haiku-5-5','Claude-Haiku-5-5','خلاصه‌سازی و استخراج نکات','خلاصه‌سازی ۱.۰','سبک',2,12000,1400,true),
  model('gemini-3.5-flash-lite','Gemini-Flash','کارهای بسیار سریع و حجیم','پردازش پایه ۰.۵','کم',1,10000,1000),
  model('gpt-5.4-nano','GPT-Flash (Nano)','کارهای بسیار سریع و حجیم','پردازش پایه ۰.۵','کم',1,10000,1000),
  model('gapgpt/deepseek-v4.1-flash','DeepSeek-V4.1-Flash (ایران)','چت و پیش‌نویس اقتصادی','پردازش سریع ۱.۰','سبک',2,12000,1400),
];
export const POWER_TIERS: PowerTier[] = ['کم','سبک','متوسط','خوب','عالی'];
export const getModelConfig = (id?: string) => AI_MODELS.find(m => m.id === id) || AI_MODELS.find(m=>m.id===DEFAULT_MODEL_ID)!;
