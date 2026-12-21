import test from 'node:test';
import assert from 'node:assert/strict';
import {bytes, planContext, selectPlan} from '../src/index.js';

const note = (id, text, extra = {}) => ({
  id, text, source: 'human', scope: 'library', topic: 't', recipients: ['write'],
  referenceStatus: 'verified', localPermission: true, expired: false,
  decisionStatus: 'uncommitted', ...extra
});
const brief = (notes, extra = {}) => ({work: 'x', input: 'q', topics: ['t'], notes, ...extra});
const refs = result => result.ok ? (JSON.parse(result.prompt).references ?? []) : [];
const expected = (base, notes, limit, reserve = 0) => {
  const out = [];
  const available = limit - reserve;
  for (const n of notes) {
    const trial = {input: 'q', references: [...out, {id: n.id, source: 'human', text: n.text}]};
    if (bytes(JSON.stringify(trial)) <= available) out.push({id: n.id, source: 'human', text: n.text});
  }
  return {base, available, out};
};

test('byte budget agrees with an independent greedy calculation at seeded boundaries', () => {
  let seed = 0x12345678;
  const notes = Array.from({length: 9}, (_, i) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return note(i + 1, `メモ${i + 1}-${'x'.repeat(3 + seed % 19)}`);
  });
  const base = bytes(JSON.stringify({input: 'q'}));
  const widths = [base - 1, base, ...Array.from({length: 80}, (_, i) => base + i)];
  for (const limit of widths) {
    const result = planContext(brief(notes), 'write', {budget: {unit: 'bytes', limit}});
    const want = expected(base, notes, limit);
    assert.equal(result.ok, limit >= base, `limit ${limit}`);
    if (result.ok) {
      assert.deepEqual(refs(result), want.out, `limit ${limit}`);
      assert.equal(result.usage.used, bytes(result.prompt));
      assert.equal(result.usage.remaining, limit - result.usage.reserve - result.usage.used);
    } else {
      assert.equal(result.reason, 'requiredTooLarge');
      assert.equal('prompt' in result, false);
    }
  }
});

test('reserve and exact fixed-part boundaries never send an over-budget prompt', () => {
  const b = brief([note(1, 'abc')]);
  const base = bytes(JSON.stringify({input: 'q'}));
  const noReference = planContext(b, 'write', {budget: {unit: 'bytes', limit: base + 20, reserve: 20}});
  assert.equal(noReference.ok, true);
  assert.deepEqual(JSON.parse(noReference.prompt), {input: 'q'});
  assert.equal(noReference.usage.remaining, 0);
  const exact = bytes(JSON.stringify({input: 'q', references: [{id: 1, source: 'human', text: 'abc'}]}));
  const at = planContext(b, 'write', {budget: {unit: 'bytes', limit: exact}});
  assert.deepEqual(refs(at).map(x => x.id), [1]);
  const below = planContext(b, 'write', {budget: {unit: 'bytes', limit: exact - 1}});
  assert.deepEqual(refs(below), []);
  assert.equal(bytes(below.prompt), exact - 1 > base ? base : bytes(below.prompt));
});

test('required content is part of the fixed budget and role fields stay isolated', () => {
  const b = brief([], {
    required: [{id: 'r', key: 'must', value: '日本語で一文'}],
    vocabulary: ['writer-only'], questions: ['reader-only']
  });
  const result = planContext(b, 'predict', {format: 'compact', budget: {unit: 'bytes', limit: 200}});
  assert.equal(result.ok, true);
  const body = JSON.parse(result.prompt);
  assert.deepEqual(body.required, [{id: 'r', key: 'must', value: '日本語で一文'}]);
  assert.deepEqual(body.vocabulary, ['writer-only']);
  assert.equal('questions' in body, false);
  const fixed = bytes(result.prompt);
  const tooSmall = planContext(b, 'predict', {budget: {unit: 'bytes', limit: fixed - 1}});
  assert.equal(tooSmall.ok, false);
  assert.equal(tooSmall.reason, 'requiredTooLarge');
});

test('expiry and audit gates are applied before budget selection', () => {
  const b = brief([
    note('live', '残す', {expiresAt: 101}),
    note('old', '期限切れ', {expired: true}),
    note('future', '未来', {expiresAt: 100}),
    note('other', '別担当', {recipients: ['explore']})
  ]);
  const result = planContext(b, 'write', {clock: () => 100, budget: {unit: 'bytes', limit: 200}});
  assert.deepEqual(refs(result).map(x => x.id), ['live']);
  const reasons = new Map(result.audit.map(x => [x.id, x.reason]));
  assert.equal(reasons.get('old'), 'expired');
  assert.equal(reasons.get('future'), 'expired');
  assert.equal(reasons.get('other'), 'recipient');
});

test('token budgets use the whole prompt and accept non-additive counters', () => {
  const count = text => text.includes('メモ') ? 12 : 4;
  const b = brief([note(1, 'メモ')]);
  const fit = planContext(b, 'write', {budget: {unit: 'tokens', limit: 12, countTokens: count}});
  assert.equal(fit.ok, true);
  assert.deepEqual(refs(fit).map(x => x.id), [1]);
  assert.equal(fit.usage.used, 12);
  const miss = planContext(b, 'write', {budget: {unit: 'tokens', limit: 11, countTokens: count}});
  assert.deepEqual(refs(miss), []);
  assert.equal(miss.usage.used, 4);
});

test('selectPlan uses the same fixed budget and judge result as planContext', async () => {
  const b = brief([note(1, '選ぶ')]);
  const limit = bytes(JSON.stringify({input: 'q', references: [{id: 1, source: 'human', text: '選ぶ'}]}));
  const result = await selectPlan(() => b, 'write', () => true, {
    budget: {unit: 'bytes', limit}, maxCandidates: 2, timeoutMs: 1000
  });
  assert.equal(result.ok, true);
  assert.deepEqual(refs(result).map(x => x.id), [1]);
  assert.equal(result.usage.used, limit);
});
