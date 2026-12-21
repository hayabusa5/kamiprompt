import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {digest} from '../v1/cases.mjs';
import {cat,usage} from '../v1/run.mjs';
import {rate,checkAnswer,blind} from '../v1/score.mjs';
import {ballot} from '../v1/blind.mjs';
import {reconcile} from '../v1/grade.mjs';
import {file,records,schedule,frozen,inputs,methods} from './plan.mjs';

const json=name=>JSON.parse(file(name+'.json'));
const sum=(xs,f)=>xs.reduce((n,x)=>n+Number(f(x)),0);

export function evaluate(){
  const runs=schedule(frozen(),records('counts')),answers=records('answers');
  assert.equal(runs.length,400);
  assert.equal(runs.length,answers.length);
  assert.deepEqual(json('schedule'),{meters:digest(file('counts.jsonl')),
    prompts:digest(inputs(runs)),calls:runs.length});
  return runs.map(({t,ids,method,gate,prompt,bare,alternatives},i)=>{
    const response=answers[i];
    usage(response,prompt,i+1);
    const shown=response.failure?{status:'failure'}:gate.check({text:response.text,evidence:response.evidence});
    const {literal,cited}=checkAnswer({t:{gold:ids,answers:t.answers},ids},response);
    assert.equal(cited,shown.status==='cited');
    // Use the same full statements for grading an answer across methods.
    // Preserve the actual prompt, sent IDs and notes for the offline report.
    return {job:{t,method,prompt,ids},response,bare,alternatives,cited,literal,action:shown.status};
  });
}
function canonical(raw){
  return raw.map(r=>{
    const {job}=r,{t}=job;
    const gold=t.canonical.map((_,i)=>i+1);
    const notes=t.canonical.map(text=>({text}));
    return {...r,job:{...job,t:{...t,gold,brief:{...t.brief,notes}}}};
  });
}

function stats(rows){
  const costs={
    calls:rows.length,bytes:sum(rows,r=>Buffer.byteLength(r.job.prompt)),bare:sum(rows,r=>r.bare),
    input:sum(rows,r=>r.response.inputTokens??0),output:sum(rows,r=>r.response.outputTokens??0),
    cached:sum(rows,r=>r.response.cachedInputTokens??0),
    ms:Math.round(sum(rows,r=>r.response.milliseconds))
  };
  const totals={};
  for(const kind of ['all','single','pair','triple']){
    const xs=kind==='all'?rows:rows.filter(r=>r.job.t.kind===kind);
    assert.equal(xs.length,{all:100,single:20,pair:40,triple:40}[kind]);
    totals[kind]={ok:sum(xs,r=>r.ok),cited:sum(xs,r=>r.cited),literal:sum(xs,r=>r.literal),
      documents:sum(xs,r=>r.job.ids.length),failures:sum(xs,r=>!!r.response.failure),
      citationsMissing:sum(xs,r=>r.action==='missing'||r.action==='abstain'),
      invalid:sum(xs,r=>r.action==='invalid')};
  }
  return {...totals,cost:costs};
}
function paired(index,a,b){
  const byId=new Map(index.get(a).map(r=>[r.job.t.id,r]));
  const deltas=new Map();
  let wins=0,losses=0,samePrompt=0,samePromptDifferentOutcome=0;
  let smallerBytes=0,fewerTokens=0,moreTokens=0;
  for(const r of index.get(b)){
    const {id,scene}=r.job.t,ref=byId.get(id);
    byId.delete(id);
    const diff=Number(r.ok)-Number(ref.ok);
    wins+=Number(diff>0);losses+=Number(diff<0);
    deltas.set(scene,(deltas.get(scene)??0)+diff);
    if(ref.job.prompt===r.job.prompt){
      samePrompt++;
      samePromptDifferentOutcome+=Number(diff!==0);
    }
    smallerBytes+=Number(Buffer.byteLength(r.job.prompt)<Buffer.byteLength(ref.job.prompt));
    fewerTokens+=Number(r.bare<ref.bare);
    moreTokens+=Number(r.bare>ref.bare);
  }
  assert.equal(byId.size,0);
  assert.equal(deltas.size,20);
  const ds=[...deltas.values()];
  let seed=1234567;
  const draw=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return ds[Math.floor(seed/2**32*ds.length)];
  };
  const sims=Array.from({length:10000},()=>sum(ds,draw)).sort((x,y)=>x-y);
  return {a,b,wins,losses,difference:wins-losses,interval:[sims[249],sims[9749]],
    samePrompt,samePromptDifferentOutcome,smallerBytes,fewerTokens,moreTokens};
}
function scores(rows){
  const index=new Map(methods.map(k=>[k,rows.filter(r=>r.job.method===k)]));
  return {methods:Object.fromEntries([...index].map(([k,xs])=>[k,stats(xs)])),
    paired:[['first','bytes'],['fewest','bytes'],['bytes','tokens']].map(([a,b])=>paired(index,a,b))};
}
export function study(){
  const raw=evaluate(),view=canonical(raw),sheet=ballot(view),decisions=json('adjudication');
  function reader(name){
    const r=json(name);
    assert.equal(Object.keys(r.marks).length,sheet.length);
    for(const {no,text} of sheet){
      const excerpt=r.marks[no];
      assert(typeof excerpt==='string'&&excerpt.trim()&&text.includes(excerpt),name+' #'+no);
    }
    return r;
  }
  const ratings=reconcile(blind(view),reader('reader-a'),reader('reader-b'),decisions);
  const resultsFor=ratings=>rate(view,ratings).map(({ok},i)=>({...raw[i],ok}));
  const rows=resultsFor(ratings);
  const bound=ok=>{
    const alternative=resultsFor(ratings.map(x=>Object.hasOwn(decisions,x.no)?{...x,ok}:x));
    return Object.fromEntries(methods.map(k=>[k,sum(alternative,r=>r.job.method===k&&r.ok)]));
  };
  const readers={distinct:ratings.length,disputed:Object.keys(decisions).length,
    sheet:digest(cat(sheet.map(r=>JSON.stringify(r)))),reject:bound(false),accept:bound(true)};
  return {rows,ratings,results:{...scores(rows),readers}};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  if(process.argv[2]==='blind')
    process.stdout.write(cat(ballot(canonical(evaluate())).map(r=>JSON.stringify(r))));
  else console.log(JSON.stringify(study().results,null,2));
}
