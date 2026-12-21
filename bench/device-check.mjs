// Explicit device-only exercise of the shipped adapter; no model is called by tests.
import assert from 'node:assert/strict';
import {input,role,samples,sha,state} from './context100/plan.mjs';
import {selections} from './context100/records.mjs';
import {selectContext,createAppleJudge} from '../src/index.js';

const adapter=createAppleJudge({executable:process.argv[2]});
const forward=selections().filter(r=>!r.reverse);
for(const [i,row] of samples.entries()) {
  const s=state(row), calls=[];
  const expected=forward[i];
  const judge=async (body,options)=>{
    const hash=sha(input(body.request,body.memo));
    assert.equal(expected.votes[calls.length].inputHash,hash);
    const start=performance.now();
    const useful=await adapter(body,options);
    calls.push({inputHash:hash,useful,elapsedMs:Number((performance.now()-start).toFixed(3))});
    return useful;
  };
  const start=performance.now();
  const result=await selectContext(()=>s,role,judge,{mode:'all'});
  const ids=(result.packet.references??[]).map(n=>n.id);
  console.log(JSON.stringify({qid:row.id,calls,ids,reason:result.reason,
    elapsedMs:Number((performance.now()-start).toFixed(3)),promptHash:sha(result.prompt)}));
  if(!['selected','none'].includes(result.reason)) process.exitCode=2;
}
