// Preserve both readers' decisions. Only disagreements may be adjudicated.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {read} from './cases.mjs';
import {blind,evaluate} from './score.mjs';

const json=name=>JSON.parse(read(name+'.json'));
export function reconcile(candidates,a,b,resolutions) {
  const numbers=new Set(candidates.map(c=>String(c.no)));
  for(const reader of [a,b]){
    assert.equal(reader.total,candidates.length);
    for(const [no,reason] of Object.entries(reader.fail)){
      assert(numbers.has(no)&&typeof reason==='string'&&reason.trim());
    }
  }
  const disputes=[];
  const rows=candidates.map(({no,key},i)=>{
    assert.equal(no,i+1);
    const first=!Object.hasOwn(a.fail,no),second=!Object.hasOwn(b.fail,no);
    if(first===second)return {no,key,ok:first};
    disputes.push(String(no));
    const decision=resolutions[no];
    assert(decision&&typeof decision.ok==='boolean'&&typeof decision.why==='string'&&decision.why.trim());
    return {no,key,ok:decision.ok};
  });
  assert.deepEqual(Object.keys(resolutions).sort(),disputes.sort());
  return rows;
}
export function grades(rows){
  return reconcile(blind(rows),json('reader-a'),json('reader-b'),json('adjudication'));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(grades(await evaluate('holdout')).map(r=>JSON.stringify(r)).join('\n'));
