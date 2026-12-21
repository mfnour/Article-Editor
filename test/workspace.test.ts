import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openQuotaLedger } from '../backend/quota';
import { evaluateCitations } from '../src/utils/citationValidator';
import { analyzeReadabilityAndTone, analyzeWordStatsAndRepetition, autoFixPersianOrthography } from '../src/utils/articleAnalyzers';

test('daily reservations survive reopening and usage settles to provider totals', () => {
  const dir = mkdtempSync(join(tmpdir(), 'article-quota-'));
  const file = join(dir, 'usage.sqlite');
  let ledger = openQuotaLedger(file);
  try {
    const reserve = () => ledger.reserve('2026-12-21','client', 10, 100, 50, 2);
    const first = reserve();
    assert.equal(first?.output, 40);
    assert.equal(reserve(), null);
    first!.settle(13);
    ledger.close();
    ledger = openQuotaLedger(file);
    const next = reserve();
    assert.equal(next?.output, 27);
    next!.settle(0, false);
    reserve()!.settle(20);
    assert.equal(reserve(), null);
  } finally { ledger.close(); rmSync(dir, {recursive:true}); }
});

test('article tools preserve Persian suffixes, punctuation and citation ranges', () => {
  assert.equal(autoFixPersianOrthography('كتاب های من'), 'کتاب‌های من');
  assert.equal(analyzeReadabilityAndTone('شاید روش مؤثر باشد.').hedgingHits, 1);
  assert.equal(analyzeWordStatsAndRepetition('|a|b|\n|---|---|\n|c|d|').tableCount, 1);
  const refs = evaluateCitations('نمونه [۱، ۳–۵]\n## منابع\n[1] A. Author. Long Article Title. 2025.', 'ieee');
  assert.deepEqual(refs.missingReferences,['3','4','5']);
  assert.equal(evaluateCitations('## مقدمه\nمتن مقاله', 'apa', {requireSectionHeading:true}).totalCount, 0);
});
