import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {plan,rows,suites} from './plan.mjs';
import {checkedUsage} from '../context100/records.mjs';
import api from '../baseline/context.js';
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const percent=n=>Math.round(n*100)/100;
export const validIndices=(indices,length)=>Array.isArray(indices)&&
  new Set(indices).size===indices.length&&
  Array.from(indices).every(n=>Number.isSafeInteger(n)&&n>=1&&n<=length);
export const orderStatus=(forwardValid,reverseValid)=>
  forwardValid&&reverseValid?'comparable':
  forwardValid?'reverseOnly':reverseValid?'forwardOnly':'both';

export async function compareJoint() {
  const {attempts}=await plan();
  const joint=rows('observed.jsonl');
  assert.equal(attempts.length,joint.length);
  const out={};
  for(const [suite,samples] of suites){
    const labels=new Map(rows('../'+suite+'/gold.jsonl').map(({id,gold})=>
      [id,Array.isArray(gold)?gold:gold?[gold]:[]]));
    const solo=rows('../'+suite+'/observed.jsonl');
    const individual=attempts.filter(j=>!j.reverse&&j.suite===suite);
    assert.equal(samples.length,individual.length);
    let pos=0;
    const stored=new Map();
    for(const j of individual) {
      const votes=[];
      for (const n of j.allowed) {
        const line=JSON.stringify({request:j.state.input,memos:[n.text]});
        const vote=solo[pos++];
        checkedUsage(vote,line,pos);
        if(!vote.failure)assert.equal(typeof vote.useful,'boolean');
        votes.push(vote);
      }
      const fail=votes.findIndex(v=>v.failure);
      stored.set(j.id,fail<0?votes:votes.slice(0,fail+1));
    }
    assert.equal(pos*(suite==='context100'?2:1),solo.length);
    const summary={};
    const normal=new Map();
    const changed=[],outputChanged=[];
    let comparable=0;
    const orderFailures={forwardOnly:[],reverseOnly:[],both:[]};
    for(const mode of ['singleCalls','joint','reverse']) {
      const s={correct:0,need:0,found:0,extra:0,errors:0,calls:0,input:0,output:0,ms:0};
      const reversed=mode==='reverse';
      for(const [i,j] of attempts.entries()) {
        if(j.suite!==suite||j.reverse!==reversed) continue;
        const gold=labels.get(j.id);
        assert(gold);
        const c=joint[i];
        checkedUsage(c,j.line,i+1);
        if(c.failure)assert.equal(c.indices,undefined);
        const single=mode==='singleCalls';
        const used=single?stored.get(j.id):[c];
        for(const v of used){
          s.ms+=v.milliseconds;s.calls++;
          s.input+=v.inputTokens??0;s.output+=v.outputTokens??0;
        }
        const indices=single?used.flatMap((vote,n)=>vote.useful?[n+1]:[]):c.indices;
        const failure=used.some(v=>v.failure)||!validIndices(indices,j.present.length);
        const picked=new Set(failure?[]:indices.map(n=>j.present[n-1].text));
        const result=await api.selectContext(()=>j.state,'explore',({memo})=>picked.has(memo));
        assert.equal(result.judged,j.allowed.length);
        const ids=(result.packet.references??[]).map(h=>h.id).sort((a,b)=>a-b);
        if(mode==='joint') normal.set(j.id,{ids,valid:!failure});
        if(reversed) {
          const forward=normal.get(j.id);
          const status=orderStatus(forward.valid,!failure);
          const different=!eq(forward.ids,ids);
          if(different) outputChanged.push(j.id);
          if(status==='comparable') {
            comparable++;
            if(different) changed.push(j.id);
          } else orderFailures[status].push(j.id);
        }
        if(failure) s.errors++;
        if(!failure&&eq(ids,gold))s.correct++;
        s.need+=gold.length;
        s.found+=gold.filter(n=>ids.includes(n)).length;
        s.extra+=ids.filter(n=>!gold.includes(n)).length;
      }
      s.ms=percent(s.ms);
      summary[mode]=s;
    }
    assert.equal(comparable+Object.values(orderFailures).flat().length,samples.length);
    out[suite]={...summary,changed,comparable,outputChanged,orderFailures};
  }
  return out;
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(JSON.stringify(await compareJoint(),null,2));
