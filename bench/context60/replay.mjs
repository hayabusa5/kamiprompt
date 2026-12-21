import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {fingerprint, read, samples, rows, state, jobs, sha} from './fixture.mjs';
import api from '../baseline/context.js';
import {checkedUsage} from '../context100/records.mjs';

export async function replayPairs() {
  assert.deepEqual(fingerprint(),JSON.parse(read('lock.json')));
  const obs=rows('observed.jsonl'), key=rows('gold.jsonl');
  assert.equal(obs.length,180);
  assert.equal(key.length,samples.length);
  const records=[];
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  for(const [i,row] of samples.entries()) {
    const s=state(row), expected=key[i].gold;
    assert.equal(key[i].id,row.id);
    assert.deepEqual(expected,[1,2,3].filter(n=>expected.includes(n)));
    const votes=obs.slice(i*3,i*3+3);
    const model=({request,memo})=>{
      const line=JSON.stringify({request,memos:[memo]});
      const v=votes.find(r=>r.inputHash===sha(line));
      if(!v||v.failure) throw Error('No valid vote');
      return v.useful;
    };
    const yes=[];
    for(const [j,v] of votes.entries()) {
      checkedUsage(v,jobs[3*i+j],3*i+j+1);
      if(!v.failure) assert.equal(typeof v.useful,'boolean');
      if(v.useful) yes.push(j+1);
    }
    const failed=votes.some(v=>v.failure);
    const controls=api.packContext(s,'explore',{maxItems:3});
    const selections={filtered:controls.packet.references.map(x=>x.id),none:[]};
    assert.deepEqual(selections.filtered,[1,2,3]);
    for (const mode of ['unique','all']) {
      const r=await api.selectContext(()=>s,'explore',model,{mode,maxItems:3});
      const ids=(r.packet.references??[]).map(x=>x.id);
      assert.deepEqual(ids,failed || (mode==='unique'&&yes.length!==1)?[]:yes);
      assert.equal(r.reason==='unavailable',failed);
      selections[mode]=ids;
    }
    records.push({id:row.id,expected,selections,failed});
  }
  const byMethod={};
  for (const method of Object.keys(records[0].selections)) {
    const exact=[],misses=[],extras=[];
    let correctSkips=0, positiveExact=0;
    for(const r of records) {
      const got=r.selections[method];
      const ok=same(got,r.expected) && (!r.failed || ['filtered','none'].includes(method));
      if(ok && r.expected.length===0) correctSkips++;
      if(ok && r.expected.length>0) positiveExact++;
      exact.push(ok);
      misses.push(...r.expected.filter(n=>!got.includes(n)));
      extras.push(...got.filter(n=>!r.expected.includes(n)));
    }
    byMethod[method]={exact:exact.filter(Boolean).length,correctSkips,positiveExact,
      missing:misses.length,extra:extras.length,
      bothCorrect:exact.filter((x,i)=>i%2===0&&x&&exact[i+1]).length,
      wrong:records.filter((r,i)=>!exact[i]).map(r=>r.id)};
  }
  const counts=[0,1,2].map(n=>records.filter(r=>r.expected.length===n).length);
  assert.deepEqual(counts,[18,24,18]);
  return {questions:records.length,neededCounts:counts,calls:obs.length,failures:obs.filter(v=>v.failure).length,
    input:obs.reduce((n,v)=>n+(v.inputTokens??0),0),output:obs.reduce((n,v)=>n+(v.outputTokens??0),0),
    methods:byMethod};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(JSON.stringify(await replayPairs(),null,2));
