import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {digest} from '../v1/cases.mjs';
import {checkAnswer,rate,evidence} from '../v1/score.mjs';
import {usage} from '../v1/run.mjs';
import {checkCitations} from '../../src/index.js';
import {ballot} from '../v1/blind.mjs';
import {schedule,file,lock,records} from './plan.mjs';

const sum=(xs,f)=>xs.reduce((n,x)=>n+Number(f(x)),0);
const keys=['rank-evidence','rank-text','coverage-evidence','coverage-text'];
const scenarios=['raw','checked','skip'];
const empty='情報不足';
export function evaluate(){
  assert.deepEqual(lock(),JSON.parse(file('design.json')));
  const blocks=schedule(),counts=records('counts'),meter=new Map();
  assert.equal(counts.length,200);
  for(const [i,{prompt}] of [...blocks[0],...blocks[3]].entries()){
    const {inputHash,tokens}=counts[i];
    assert.equal(inputHash,digest(prompt));
    assert(Number.isSafeInteger(tokens)&&tokens>0);
    if(meter.has(prompt))assert.equal(meter.get(prompt),tokens);
    meter.set(prompt,tokens);
  }
  return blocks.flatMap((jobs,i)=>{
    const answers=records('block-'+i);
    assert.equal(answers.length,jobs.length);
    return jobs.map((job,j)=>{
      const response=answers[j];
      usage(response,job.prompt,j+1);
      assert(meter.has(job.prompt));
      const selected=evidence({gold:job.t.known},job.ids);
      return {job,response,bare:meter.get(job.prompt),...selected,...checkAnswer(job,response)};
    });
  });
}

// No task labels enter the policy. Every change to the answer is explicit.
export function present(job,response,mode){
  assert(scenarios.includes(mode));
  if(mode==='skip'&&job.plan.ok&&job.plan.reason==='none')
    return {action:'skip',text:empty,evidence:[]};
  if(response.failure)return {action:'failure'};
  const {text,evidence}=response;
  if(mode==='raw')return {action:'raw',text,evidence};
  const value=checkCitations(job.plan,{text,evidence});
  if(value.status==='invalid')return {action:'invalid'};
  if(value.status==='abstain')return {action:'abstain',text:empty,evidence:[]};
  return {action:'cited',text:value.text,evidence:value.evidence};
}
export function expand(raw,ratings){
  const rows=rate(raw,ratings);
  return rows.flatMap(r=>scenarios.map(mode=>{
    const {job,response}=r,shown=present(job,response,mode);
    const skipped=shown.action==='skip';
    const replaced=skipped||shown.action==='abstain';
    const valid=!['failure','invalid'].includes(shown.action);
    const unanswerable=job.t.gold.length===0;
    const cited=valid&&checkAnswer(job,shown).cited;
    const literal=valid&&checkAnswer(job,shown).literal;
    const ok=valid&&(replaced?unanswerable:r.ok);
    if(!replaced&&valid)assert.equal(shown.text,response.text);
    return {...r,job:{...job,method:job.method+'-'+mode},shown,skipped,unanswerable,ok,cited,literal,
      unsupported:unanswerable&&valid&&shown.evidence.length>0};
  }));
}
function stats(group){
  const calls=group.filter(r=>!r.skipped);
  const cost={calls:calls.length,bytes:sum(calls,r=>Buffer.byteLength(r.job.prompt)),
    bare:sum(calls,r=>r.bare),input:sum(calls,r=>r.response.inputTokens??0),
    output:sum(calls,r=>r.response.outputTokens??0),cached:sum(calls,r=>r.response.cachedInputTokens??0),
    ms:Math.round(sum(calls,r=>r.response.milliseconds))};
  const byKind={};
  for(const [kind,n] of [['single',20],['pair',40],['absent',20],['partial',20],['all',100]]){
    const part=kind==='all'?group:group.filter(r=>r.job.t.kind===kind);
    assert.equal(part.length,n);
    byKind[kind]=Object.fromEntries(['hits','extra','exact','complete','cited','literal','ok',
      'unsupported','skipped'].map(k=>[k,sum(part,r=>r[k])]));
    byKind[kind].failures=sum(part,r=>r.shown.action==='failure');
    byKind[kind].invalid=sum(part,r=>r.shown.action==='invalid');
    byKind[kind].abstain=sum(part,r=>r.shown.action==='abstain');
    byKind[kind].nonstandard=sum(part,r=>r.unanswerable&&r.shown.evidence?.length===0&&r.shown.text.trim()!==empty);
  }
  return {cost,...byKind};
}
function difference(rows,a,b){
  const first=new Map(rows.filter(r=>r.job.method===a).map(r=>[r.job.t.id,r]));
  const scores=new Map();
  let wins=0,losses=0;
  for(const r of rows.filter(r=>r.job.method===b)){
    const {scene,id}=r.job.t;
    const diff=Number(r.ok)-Number(first.get(id).ok);
    first.delete(id);
    wins+=Number(diff>0);losses+=Number(diff<0);
    scores.set(scene,(scores.get(scene)??0)+diff);
  }
  assert.equal(first.size,0);assert.equal(scores.size,20);
  const ds=[...scores.values()];
  let seed=1234567;
  const draw=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return ds[Math.floor(seed/2**32*ds.length)];};
  const samples=Array.from({length:10000},()=>sum(ds,draw)).sort((x,y)=>x-y);
  return {a,b,wins,losses,difference:wins-losses,interval:[samples[249],samples[9749]]};
}
export function report(rows){
  const methods=Object.fromEntries(keys.flatMap(key=>scenarios.map(mode=>{
    const name=key+'-'+mode;
    return [name,stats(rows.filter(r=>r.job.method===name))];
  })));
  const paired=[['rank-evidence-raw','rank-text-checked'],['rank-evidence-checked','rank-text-checked'],
    ['rank-evidence-raw','coverage-text-checked'],['rank-text-checked','coverage-text-checked'],
    ...keys.map(k=>[k+'-raw',k+'-checked'])].map(([a,b])=>difference(rows,a,b));
  return {methods,paired};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const rows=evaluate();
  if(process.argv[2]==='blind')console.log(ballot(rows).map(x=>JSON.stringify(x)).join('\n'));
  else if(process.argv[2]==='rated')console.log(JSON.stringify(report(expand(rows,records('ratings'))),null,2));
  else throw Error('Expected blind or rated');
}
