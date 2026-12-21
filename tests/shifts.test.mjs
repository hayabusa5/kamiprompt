import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const {run}=createRequire(import.meta.url)('../examples/shifts.cjs');

test('複数担当の業務メモを更新し、遅延した旧計画を破棄する',async()=>{
  const result=await run();
  assert.equal(result.revision,2);
  assert.equal(result.delayedResult.reason,'stale');
  assert(result.predict.prompt.includes('豆は棚Aに12袋ある'));
  assert(result.integrate.prompt.includes('牛乳は火曜の午前に納品される'));
  assert(result.current.prompt.includes('豆は棚Aに18袋ある'));
  assert(!result.current.prompt.includes('旧冷蔵庫'));
});
