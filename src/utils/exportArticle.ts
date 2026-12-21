import { Document, Packer, Paragraph } from 'docx';
function download(content: BlobPart, name: string, type: string) { const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000); }
export function exportToMarkdown(text:string,title:string) {download(text,`${title}.md`,'text/markdown');}
export function exportToText(text:string,title:string) {download(text,`${title}.txt`,'text/plain');}
export function exportToHtml(text:string,title:string,_meta?:unknown) {download(`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>${title}</title><pre>${text.replaceAll('<','&lt;')}</pre></html>`,`${title}.html`,'text/html');}
export function exportToLatex(text:string,title:string) {download(`\\documentclass{article}\n\\begin{document}\n${text.replaceAll('\\','\\textbackslash{}')}\n\\end{document}`,`${title}.tex`,'application/x-tex');}
export async function exportToDocx(text:string,title:string,_meta?:unknown) {const doc=new Document({sections:[{children:text.split('\n').map(line=>new Paragraph(line))}]});download(await Packer.toBlob(doc),`${title}.docx`,'application/vnd.openxmlformats-officedocument.wordprocessingml.document');}
