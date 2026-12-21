import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAbstractAndKeywords, analyzeClaimsAndPlaceholders, analyzePersianOrthography, autoFixPersianOrthography, evaluateSubmissionChecklist } from '../src/utils/articleAnalyzers';
import { evaluateCitations, importBibliography } from '../src/utils/citationValidator';
import { AI_MODELS } from '../src/data/defaults';
import { selectModelForPrompt } from '../src/utils/modelRouter';

test('Persian orthography detects and fixes common imported text issues', () => {
  const text = 'كتاب ها  می رود ، و يک جمله.';
  const report = analyzePersianOrthography(text);
  assert.ok(report.totalIssues >= 4);
  const fixed = autoFixPersianOrthography(text);
  assert.match(fixed, /کتاب‌ها/);
  assert.match(fixed, /می‌رود/);
  assert.equal(analyzePersianOrthography(fixed).totalIssues, 0);
});

test('abstract, keywords, claims and checklist reflect actual text', () => {
  const text = '# عنوان پژوهش درباره داده‌ها\n\n## چکیده\nهدف پژوهش بررسی داده‌هاست. روش پیمایش به کار رفت. یافته‌ها تفاوت را نشان داد. نتیجه‌گیری کاربرد روش است.\n\nکلیدواژه‌ها: داده، پژوهش، پیمایش\n\n## مقدمه\nهمیشه درست است. [TODO]\n\n## منابع\n[1] A. Author, Title, 2024.';
  const abstract = analyzeAbstractAndKeywords(text, 60);
  assert.equal(abstract.found, true);
  assert.equal(abstract.keywordCount, 3);
  assert.equal(abstract.hasMethods, true);
  const claims = analyzeClaimsAndPlaceholders(text);
  assert.equal(claims.absoluteClaims[0]?.term, 'همیشه');
  assert.deepEqual(claims.placeholders, ['[TODO]']);
  const checklist = evaluateSubmissionChecklist(text);
  assert.ok(checklist.passedCount >= 3);
});

test('numbered references report missing references and bad sequence', () => {
  const report = evaluateCitations('متن [1] و [3]\n\n## منابع\n[1] A. Author, Article Title, 2024.\n[2] B. Author, Another Title, 2023.', 'ieee', {requireSectionHeading:true});
  assert.equal(report.totalCount, 2);
  assert.deepEqual(report.missingReferences, ['3']);
  assert.deepEqual(report.uncitedReferences, [2]);
});

test('Persian numerals and wrapped references are parsed', () => {
  const report = evaluateCitations('متن [۱]\n\n## منابع\n[۱] نویسنده، عنوان مقاله، ۱۴۰۲.\nنام مجله، شماره ۲.', 'ieee');
  assert.equal(report.totalCount, 1);
  assert.equal(report.entries[0].status, 'valid');
  assert.deepEqual(report.missingReferences, []);
});

test('all configured models are unique and automatic routing stays economical', () => {
  assert.equal(new Set(AI_MODELS.map(m=>m.id)).size, AI_MODELS.length);
  assert.equal(selectModelForPrompt('سلام').modelId, 'gapgpt/deepseek-v4.1-flash');
  assert.equal(selectModelForPrompt('لطفاً داوری مقاله را انجام بده').modelId, 'gpt-6.3-astra');
  assert.equal(selectModelForPrompt('تصویر را بررسی کن',[{id:'a',name:'a.png',mimeType:'image/png',kind:'image'}]).modelId,'claude-haiku-5-5');
  assert.equal(selectModelForPrompt('این نمودار را تحلیل کن',[{id:'a',name:'a.png',mimeType:'image/png',kind:'image'}]).modelId,'gemini-4-argon');
  assert.equal(selectModelForPrompt('اصلاح گرامر متن').modelId,'gpt-6-luna');
});

test('BibTeX and RIS imports produce reviewable references', () => {
  const bib = '@article{key,\n author={A. Researcher},\n title={A Useful Study},\n year={2024},\n journal={Journal X}\n}';
  const ris = 'TY  - JOUR\nAU  - A. Researcher\nTI  - A Useful Study\nPY  - 2024\nJO  - Journal X\nER  -';
  assert.equal(evaluateCitations(importBibliography(bib,'.bib','ieee'),'ieee').totalCount,1);
  assert.equal(evaluateCitations(importBibliography(ris,'.ris','apa'),'apa').totalCount,1);
});

test('author-year citations match only leading author and report unused entries', () => {
  const text = 'پژوهش (Smith, 2024) و (Jones, 2021).\n\n## References\nSmith, A. (2024). Evidence in research. Journal X.\nBrown, B. (2022). Other evidence. Journal Y.';
  const report = evaluateCitations(text, 'apa', {requireSectionHeading:true});
  assert.deepEqual(report.missingReferences, ['jones 2021']);
  assert.deepEqual(report.uncitedReferences, [2]);
});

test('reference continuation and non-heading section words are handled conservatively', () => {
  const text = '# A Useful Research Article\n\n## Abstract\nThe introduction to the topic gives background. We used data and report results.\n\nKeywords: study, data, methods\n\n## References\n[1] A. Author, A Useful Study, 2024.\nJournal X, volume 2.\n[2] B. Author, Another Study, 2023.';
  const report = evaluateCitations(text, 'ieee', {requireSectionHeading:true});
  assert.equal(report.totalCount, 2);
  assert.match(report.entries[0].raw, /Journal X/);
  assert.ok(analyzeAbstractAndKeywords(text, 100).wordCount > 10);
});


test('no in-text citations reports all listed references as unused', () => {
  const report = evaluateCitations('متن بدون ارجاع\n\n## منابع\n[1] A. Author, Article Title, 2024.\n[2] B. Author, Another Title, 2023.', 'ieee');
  assert.deepEqual(report.uncitedReferences, [1,2]);
});

test('ambiguous author-year matches remain reviewable rather than falsely unused', () => {
  const report = evaluateCitations('متن (Smith, 2024).\n\n## References\nSmith, A. (2024). First Study. Journal A.\nSmith, B. (2024). Second Study. Journal B.', 'apa');
  assert.deepEqual(report.uncertainMatches, ['smith 2024']);
  assert.deepEqual(report.uncitedReferences, []);
});
