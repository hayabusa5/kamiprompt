import test from 'node:test';
import assert from 'node:assert/strict';
import {readRows,read,combine} from '../bench/context100/plan.mjs';
import {selections} from '../bench/context100/records.mjs';
import {evaluate} from '../bench/context100/grade.mjs';
import {replayPairs} from '../bench/context60/replay.mjs';
import {read as readPairs} from '../bench/context60/fixture.mjs';

test('independent fixtures replay all seven conditions from recorded data without a model',async()=>{
  const {result,rows}=await evaluate();
  assert.deepEqual(result,JSON.parse(read('summary.json')));
  assert.deepEqual(rows,readRows('rows.jsonl'));
  assert.deepEqual(await replayPairs(),JSON.parse(readPairs('summary.json')));
});
test('reject a missing, misaligned, untyped or mismatched observation',()=>{
  for(const fn of [
    rs=>rs.pop(),
    rs=>rs[0].sequence=3,
    rs=>rs[0].inputHash='no',
    rs=>rs[0].prompt='wrong',
    rs=>rs[0].useful='false',
    rs=>rs[0].milliseconds=-1,
    rs=>rs[0].failure='inconsistent'
  ]) {
    const records=readRows('observed.jsonl');
    fn(records);
    assert.throws(()=>selections(records));
  }
  assert.equal(combine([{id:1,useful:true},{id:2,failure:'timeout'}]).reason,'failure');
  assert.equal(combine([{id:1,useful:true},{id:2,useful:true}]).reason,'ambiguous');
});
