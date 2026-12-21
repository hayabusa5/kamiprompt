import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {readRows,sha,samples,role,state} from './context100/plan.mjs';
import {selections} from './context100/records.mjs';
import api from './baseline/context.js';

export async function checkAdapter() {
  const rt=readRows('runtime.jsonl'), forward=selections().filter(x=>!x.reverse);
  assert.equal(rt.length,100);
  let changed=0, calls=0;
  for(const [i,r] of rt.entries()) {
    const actual=state(samples[i]), group=forward[i];
    assert.equal(r.qid,group.qid);
    assert.equal(r.calls.length,group.votes.length);
    assert(Number.isFinite(r.elapsedMs)&&r.elapsedMs>=0);
    let j=0;
    const result=await api.selectContext(()=>actual,role,({request,memo})=>{
      const vote=group.votes[j];
      const call=r.calls[j++];
      calls++;
      assert.equal(call.inputHash,vote.inputHash);
      assert.equal(sha(JSON.stringify({request,memos:[memo]})),call.inputHash);
      assert(Number.isFinite(call.elapsedMs)&&call.elapsedMs>=0);
      assert.equal(typeof call.useful,'boolean');
      if (call.useful!==vote.useful) changed++;
      return call.useful;
    },{mode:'all'});
    assert.equal(r.reason,result.reason);
    assert.equal(sha(result.prompt),r.promptHash);
    assert.deepEqual(r.ids,(result.packet.references??[]).map(n=>n.id));
  }
  const ms=rt.map(x=>x.elapsedMs).sort((a,b)=>a-b);
  return {questions:rt.length,calls,changedVotes:changed,
    elapsed:{sumMs:Number(ms.reduce((a,x)=>a+x).toFixed(3)),p50Ms:ms[49],p95Ms:ms[94]}};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(JSON.stringify(await checkAdapter(),null,2));
