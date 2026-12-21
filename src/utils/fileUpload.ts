import type { ChatAttachment } from '../types';

export async function processUploadedFile(file: File): Promise<ChatAttachment> {
  const mimeType = file.type || 'application/octet-stream';
  const image = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mimeType);
  if (!file.size || file.size > 15 * 1024 * 1024) throw Error('یک فایل غیرخالی با حجم حداکثر ۱۵ مگابایت انتخاب کنید.');
  if (!image && !/\.(pdf|docx|xlsx?|csv|txt|md|markdown|rtf|tex|json)$/i.test(file.name))
    throw Error('این قالب پشتیبانی نمی‌شود. متن، PDF، Word، Excel یا تصویر انتخاب کنید.');

  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(Error('خواندن فایل ناموفق بود.'));
    reader.readAsDataURL(file);
  });
  const data = url.slice(url.indexOf(',') + 1);
  const info = { id: crypto.randomUUID(), name: file.name, size: file.size, mimeType };
  if (image) return { ...info, kind: 'image', data };

  const response = await fetch('/api/files/parse', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: file.name, mimeType, data })
  });
  const result = await response.json();
  if (!response.ok || !result.extractedText?.trim()) throw Error(result.error || 'متن قابل خواندن یافت نشد.');
  return { ...info, kind: result.kind, extractedText: result.extractedText };
}
