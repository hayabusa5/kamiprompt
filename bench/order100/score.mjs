import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {schedule,records,inputs,method,lock,file} from './plan.mjs';
import {digest} from '../v1/cases.mjs';
import {usage} from '../v1/run.mjs';
import {checkAnswer,evidence,rate} from '../v1/score.mjs';
import {ballot} from '../v1/blind.mjs';

const total=(xs,fn)=>xs.reduce((a,x)=>a+Number(fn(x)),0);
export function evaluate(){
  assert.deepEqual(lock(),JSON.parse(file('design.json')));
  const scheduleRows=schedule(),counts=records('counts');
  assert.equal(counts.length,300);
  const costs=new Map();
  for(const [i,{prompt}] of [...scheduleRows[0],...scheduleRows[3]].entries()){
    const {inputHash,tokens}=counts[i];
    assert.equal(inputHash,digest(prompt));
    assert(Number.isSafeInteger(tokens)&&tokens>0);
    if(costs.has(prompt))assert.equal(costs.get(prompt),tokens);
    costs.set(prompt,tokens);
  }
  return scheduleRows.flatMap((jobs,i)=>{
    const replies=records('block-'+i);
    assert.equal(replies.length,jobs.length);
    return jobs.map((job,j)=>{
      const response=replies[j];
      usage(response,job.prompt,j+1);
      assert(costs.has(job.prompt));
      return {job,response,bare:costs.get(job.prompt),
        ...evidence(job.t,job.ids),...checkAnswer(job,response)};
    });
  });
}
export function aggregate(rows) {
  return Object.fromEntries(inputs.flatMap(input=>['evidence','text'].map(output=>{
    const key=method(input,output);
    const group=rows.filter(r=>r.job.method===key);
    assert.equal(group.length,100);
    const byKind={};
    for(const [kind,count] of [['single',20],['pair',60],['absent',20],['all',100]]){
      const part=kind==='all'?group:group.filter(r=>r.job.t.kind===kind);
      assert.equal(part.length,count);
      byKind[kind]=Object.fromEntries(['hits','extra','exact','complete','cited','literal','ok'].map(k=>
        [k,total(part,r=>r[k])]));
    }
    const cost={bytes:total(group,r=>Buffer.byteLength(r.job.prompt)),bare:total(group,r=>r.bare),
      failures:total(group,r=>!!r.response.failure),ms:Math.round(total(group,r=>r.response.milliseconds))};
    for(const k of ['inputTokens','outputTokens','cachedInputTokens'])cost[k]=total(group,r=>r.response[k]??0);
    return [key,{...byKind,cost}];
  })));
}
function compare(rows,a,b,kind) {
  const target=r=>kind==='all'||r.job.t.kind===kind;
  const first=new Map(rows.filter(r=>target(r)&&r.job.method===a).map(r=>[r.job.t.id,r]));
  const deltas=new Map();
  let wins=0,losses=0,identical=0;
  for(const r of rows.filter(r=>target(r)&&r.job.method===b)){
    const t=r.job.t, base=first.get(t.id);
    first.delete(t.id);
    identical+=Number(r.job.prompt===base.job.prompt);
    const diff=Number(r.ok)-Number(base.ok);
    wins+=Number(diff>0);
    losses+=Number(diff<0);
    deltas.set(t.scene,(deltas.get(t.scene)??0)+diff);
  }
  assert.equal(first.size,0);
  assert.equal(deltas.size,20);
  const ds=[...deltas.values()];
  let seed=1234567;
  const draw=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return ds[Math.floor(seed/2**32*ds.length)];};
  const samples=Array.from({length:10000},()=>total(ds,draw)).sort((x,y)=>x-y);
  return {a,b,kind,identical,wins,losses,difference:wins-losses,interval:[samples[249],samples[9749]]};
}
export function report(rows) {
  const pairs=[['rank-evidence','rank-text'],['rank-evidence','reverse-evidence'],
    ['rank-text','reverse-text'],['reverse-evidence','reverse-text'],['coverage-evidence','coverage-text'],
    ['rank-evidence','coverage-evidence'],['rank-text','coverage-text']];
  return {methods:aggregate(rows),paired:pairs.flatMap(([a,b])=>['pair','all'].map(k=>compare(rows,a,b,k)))};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const rows=evaluate();
  if(process.argv[2]==='blind')console.log(ballot(rows).map(x=>JSON.stringify(x)).join('\n'));
  else if(process.argv[2]==='rated')console.log(JSON.stringify(report(rate(rows,records('ratings'))),null,2));
  else throw Error('Expected blind or rated');
}
