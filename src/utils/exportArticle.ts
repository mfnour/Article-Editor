const escapeHtml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function download(content: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function exportToMarkdown(text: string, title: string) {
  download(text, title + '.md', 'text/markdown;charset=utf-8');
}
export function exportToText(text: string, title: string) {
  download(text, title + '.txt', 'text/plain;charset=utf-8');
}
export function exportToHtml(text: string, title: string, _meta?: unknown) {
  const content = `<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>${escapeHtml(title)}</title><pre style="white-space:pre-wrap">${escapeHtml(text)}</pre></html>`;
  download(content, title + '.html', 'text/html');
}
export function exportToLatex(text: string, title: string) {
  const escapes: Record<string,string> = {
    '\\':'\\textbackslash{}', '~':'\\textasciitilde{}', '^':'\\textasciicircum{}'
  };
  const clean = text.replace(/[\\{}$%&_#~^]/g, c => escapes[c] ?? '\\' + c);
  download('\\documentclass{article}\n\\usepackage{xepersian}\n\\settextfont{Amiri}\n\\begin{document}\n' + clean + '\n\\end{document}', title + '.tex', 'application/x-tex');
}
export async function exportToDocx(text: string, title: string, meta?: {journalName?: string; articleType?: string; citationStyle?: string}) {
  const { Document, Packer, Paragraph } = await import('docx');
  const doc = new Document({
    title, subject: meta?.journalName,
    sections: [{children: text.split('\n').map(line => new Paragraph({text: line, bidirectional: true}))}]
  });
  download(await Packer.toBlob(doc), title + '.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}
