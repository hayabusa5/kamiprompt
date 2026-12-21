import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {digest} from '../v1/cases.mjs';
import {usage} from '../v1/run.mjs';
import {checkAnswer,evidence,rate} from '../v1/score.mjs';
import {ballot} from '../v1/blind.mjs';
import {file,records,lock,schedule} from './plan.mjs';
import {policy} from './policies.mjs';

export function evaluate(){
  const design=JSON.parse(file('design.json'));
  assert.deepEqual(lock(),design);
  const responses=records('answers'),counts=records('counts'),byPrompt=new Map();
  assert.equal(responses.length,design.calls);
  assert.equal(counts.length,design.calls);
  let i=0;
  const all=schedule().map(job=>{
    if(!job.send)return {job};
    const response=responses[i],count=counts[i++];
    usage(response,job.prompt,i);
    assert.equal(count.inputHash,digest(job.prompt));
    assert(Number.isSafeInteger(count.tokens)&&count.tokens>0);
    if(byPrompt.has(job.prompt))assert.equal(byPrompt.get(job.prompt),count.tokens);
    byPrompt.set(job.prompt,count.tokens);
    return {job,response,bare:count.tokens,...checkAnswer(job,response)};
  });
  assert.equal(i,design.calls);
  return all;
}
export const sent=rows=>rows.filter(x=>x.job.send);
const empty=action=>({action,text:'情報不足',evidence:[]});
export function present(gate,response){
  if(gate.status==='missing')return empty('skip');
  assert.equal(gate.status,'ready');
  if(response.failure)return {action:'failure'};
  const {text,evidence}=response;
  const out=gate.check({text,evidence});
  if(out.status==='invalid')return {action:'invalid'};
  if(out.status==='abstain'||out.status==='missing')return empty(out.status);
  assert.equal(out.status,'cited');
  return {action:'cited',text:out.text,evidence:out.evidence};
}
export function expand(raw,ratings){
  const judged=new Map(rate(sent(raw),ratings).map(r=>[r.job,r]));
  return raw.flatMap(({job})=>{
    const {method,t,plan}=job;
    const modes=method==='index'?['fields']:['plain','count','split','fields','drop'];
    const rated=judged.get(job);
    return modes.map(mode=>{
      const gate=policy(mode,plan,t.wanted,t.catalog);
      if(method==='index')assert.equal(gate.status==='ready',job.send);
      const shown=present(gate,rated?.response);
      const skipped=shown.action==='skip';
      const abstained=['skip','abstain','missing'].includes(shown.action);
      const citedAnswer=shown.action==='cited';
      const valid=abstained||citedAnswer;
      const unanswerable=!t.gold.length;
      const ok=abstained?unanswerable:citedAnswer&&rated.ok;
      const ids=skipped?[]:job.ids;
      const selection=evidence({gold:t.known},ids);
      const grading=valid?checkAnswer({...job,ids},shown):{cited:false,literal:false};
      return {job:{...job,ids,method:method+'-'+mode},shown,ok,skipped,
        estimated:method!=='index'&&mode!=='plain',
        response:skipped?null:rated.response,bare:skipped?0:rated.bare,
        unsupported:unanswerable&&citedAnswer,wrongHold:!unanswerable&&abstained,
        ...selection,...grading};
    });
  });
}

const sum=(xs,f)=>xs.reduce((r,x)=>r+Number(f(x)),0);
function summarize(rows){
  const sent=rows.filter(r=>!r.skipped);
  const cost={estimated:rows[0].estimated,calls:sent.length,
    bytes:sum(sent,r=>Buffer.byteLength(r.job.prompt)),bare:sum(sent,r=>r.bare),
    input:sum(sent,r=>r.response.inputTokens??0),output:sum(sent,r=>r.response.outputTokens??0),
    cached:sum(sent,r=>r.response.cachedInputTokens??0),ms:Math.round(sum(sent,r=>r.response.milliseconds))};
  const part={};
  for(const kind of ['single','pair','joint','absent','partial','all']){
    const g=kind==='all'?rows:rows.filter(r=>r.job.t.kind===kind);
    assert.equal(g.length,kind==='all'?100:20);
    assert.equal(new Set(g.map(r=>r.job.t.id)).size,g.length);
    part[kind]=Object.fromEntries(['ok','cited','literal','skipped','unsupported','wrongHold',
      'exact','hits','extra'].map(k=>[k,sum(g,r=>r[k])]));
    for(const a of ['invalid','failure','abstain','missing','cited'])
      part[kind][a+'Count']=sum(g,r=>r.shown.action===a);
  }
  return {cost,...part};
}
function paired(index,a,b){
  const byId=new Map(index.get(a).map(r=>[r.job.t.id,r]));
  const byScene=new Map();
  let wins=0,losses=0;
  for(const r of index.get(b)){
    const {id,scene}=r.job.t;
    const diff=Number(r.ok)-Number(byId.get(id).ok);
    byId.delete(id);
    wins+=Number(diff>0);losses+=Number(diff<0);
    byScene.set(scene,(byScene.get(scene)??0)+diff);
  }
  assert.equal(byId.size,0);
  assert.equal(byScene.size,20);
  const ds=[...byScene.values()];
  let seed=1234567;
  const draw=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return ds[Math.floor(seed/2**32*ds.length)];};
  const s=Array.from({length:10000},()=>sum(ds,draw)).sort((x,y)=>x-y);
  return {a,b,wins,losses,difference:wins-losses,interval:[s[249],s[9749]]};
}
export function report(rows){
  const index=new Map();
  for(const r of rows){
    const key=r.job.method;
    if(!index.has(key))index.set(key,[]);
    index.get(key).push(r);
  }
  assert.equal(index.size,11);
  const methods=Object.fromEntries([...index].map(([name,g])=>[name,summarize(g)]));
  const comparisons=['rank','coverage'].flatMap(k=>
    ['fields','count','split','drop'].map(m=>[k+'-plain',k+'-'+m]));
  comparisons.push(['rank-plain','index-fields'],['rank-fields','index-fields']);
  return {methods,paired:comparisons.map(([a,b])=>paired(index,a,b))};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const raw=evaluate();
  if(process.argv[2]==='blind')console.log(ballot(sent(raw)).map(x=>JSON.stringify(x)).join('\n'));
  else if(process.argv[2]==='rated')console.log(JSON.stringify(report(expand(raw,records('ratings'))),null,2));
  else throw Error('Expected blind or rated');
}
