import type { ChatAttachment } from '../types';
export async function processUploadedFile(file: File): Promise<ChatAttachment> {
 if(file.size>15*1024*1024) throw Error('حجم فایل باید کمتر از ۱۵ مگابایت باشد.');
 const id=crypto.randomUUID(), mimeType=file.type || 'application/octet-stream';
 if(mimeType.startsWith('image/') || mimeType==='application/pdf') {
  const data=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]||'');r.onerror=()=>reject(Error('خواندن فایل ناموفق بود.'));r.readAsDataURL(file);});
  return {id,name:file.name,mimeType,kind:mimeType==='application/pdf'?'pdf':'image',data,size:file.size,previewUrl:mimeType.startsWith('image/')?`data:${mimeType};base64,${data}`:undefined};
 }
 const base64=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]||'');r.onerror=()=>reject(Error('خواندن فایل ناموفق بود.'));r.readAsDataURL(file);});
 const response=await fetch('/api/files/parse',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:file.name,mimeType,data:base64})});
 const result=await response.json();if(!response.ok) throw Error(result.error||'پردازش فایل ناموفق بود.');
 return {id,name:file.name,mimeType,kind:result.kind,extractedText:result.extractedText,size:file.size};
}
