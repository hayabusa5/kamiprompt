import assert from 'node:assert/strict';
import { jobs, samples, state, readRows, controls, packet, combine, sha, read, fingerprint } from './plan.mjs';

export function checkedUsage(sample,line,sequence) {
  assert.equal(sample.sequence,sequence);
  assert.equal(sample.inputHash,sha(line));
  assert(Number.isFinite(sample.milliseconds) && sample.milliseconds>=0);
  if(sample.failure!==undefined) {
    assert(typeof sample.failure==='string' && sample.failure.length>0);
    assert.equal(sample.useful,undefined);
    assert.equal(sample.evidence,undefined);
    assert.equal(sample.text,undefined);
  } else {
    for (const k of ['inputTokens','cachedInputTokens','outputTokens'])
      assert(Number.isSafeInteger(sample[k]) && sample[k]>=0);
    assert(sample.inputTokens>=sample.cachedInputTokens);
  }
}
export function selections(observed = readRows('observed.jsonl')) {
  assert.deepEqual(fingerprint(),JSON.parse(read('lock.json')));
  assert.equal(observed.length,jobs.length);
  const all=new Map();
  for (const [i,job] of jobs.entries()) {
    const rec=observed[i];
    checkedUsage(rec,job.line,i+1);
    if(!rec.failure) assert.equal(typeof rec.useful,'boolean');
    const {request,memos}=JSON.parse(job.line);
    assert.equal(rec.prompt,'依頼　'+JSON.stringify(request)+'\n参考メモ　'+JSON.stringify(memos[0])+
      '\nこの依頼のために、このメモを直接使えますか？');
    const k=job.qid+job.reverse;
    if(!all.has(k)) all.set(k,[]);
    all.get(k).push({...rec,id:job.id});
  }
  const out=[];
  for(const reverse of [false,true]) for(const row of samples) {
    const s=state(row,reverse), votes=all.get(row.id+reverse);
    const {ids,reason}=combine(votes);
    const methods={...controls(s),apple:ids};
    const packets={};
    for(const [name,list] of Object.entries(methods)) packets[name]=packet(s,list);
    out.push({qid:row.id,reverse,methods,packets,votes,reason});
  }
  return out;
}
export const arms=['current','filtered','filteredLexical','apple'];
export function answerPlan(sel) {
  const items=[];
  const forward=sel.filter(x=>!x.reverse);
  assert.equal(forward.length,100);
  // Rotate the first method; each method occupies each slot 25 times.
  for(const [i,x] of forward.entries()) {
    for(let pos=0;pos<arms.length;pos++) {
      const method=arms[(pos+i)%arms.length];
      const body=JSON.stringify(x.packets[method]);
      items.push({qid:x.qid,method,body});
    }
  }
  return items;
}
export function counterPlan(sel) {
  return [...new Set(sel.filter(x=>!x.reverse).flatMap(x=>Object.values(x.packets).map(p=>JSON.stringify(p))))];
}
