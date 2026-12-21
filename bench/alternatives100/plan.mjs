import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {read,lines,digest,trials} from '../v1/cases.mjs';
import {cat,role} from '../v1/run.mjs';
import {tasks as groups} from '../groups100/plan.mjs';
import {tasks as ordering,source} from '../order100/plan.mjs';
import {tasks as citation} from '../citations100/plan.mjs';
import {planContext,requireSources,planSources} from '../../src/index.js';

export const file=name=>read('../alternatives100/'+name);
export const records=name=>lines('../alternatives100/'+name+'.jsonl');
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
const sorted=(xs,key)=>xs.map(x=>[key(x),x])
  .sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,x])=>x);
const confirmation=s=>digest('alt-confirm/'+s);
const questions=[[0],[0,1],[1,2],[0,2,3],[1,2,3]];
const combinations=[[0,1],[1,2],[2,3],[0,2,3]];
const budget={unit:'bytes',limit:4096};
export const methods=['first','fewest','bytes','tokens'];

function catalog({id,facts,topic},i){
  const prose=keys=>keys.map(k=>facts[k].sentence).join('');
  const card=keys=>topic+'｜'+keys.map(k=>facts[k].label+'＝'+facts[k].value).join('、');
  const options=facts.flatMap((_,k)=>[prose,card].map(render=>({keys:[k],text:render([k])})));
  for(const [j,keys] of combinations.entries()){
    const render=(i+j)%2===0?prose:card;
    options.push({keys,text:render(keys)});
  }
  const entries=sorted(options,o=>digest('alternatives/sources/'+id+'/'+o.text));
  assert.equal(new Set(entries.map(o=>norm(o.text))).size,12);
  for(const {keys,text} of entries)for(const [k,f] of facts.entries())
    assert.equal(text.includes(f.value),keys.includes(k),id+' '+text+' '+f.value);
  return entries;
}

export function tasks(){
  const older=[...ordering(),...citation(),...groups(),...['dev','holdout','english'].flatMap(trials)];
  const used=new Set(older.map(t=>norm(t.brief.input)));
  for(const dir of ['context100','context60','validation100'])
    for(const scene of lines('../'+dir+'/input.jsonl'))
      for(const q of scene.questions??[scene])used.add(norm(q.request));
  assert.equal(used.size,860);
  const cases=records('input'),rows=[],truth={};
  assert.equal(cases.length,20);
  for(const [i,scene] of cases.entries()){
    const {id,topic,facts}=scene;
    assert.equal(id,'A'+String(i+1).padStart(2,'0'));
    assert.equal(facts.length,4);
    assert.equal(new Set(facts.map(f=>f.label)).size,4);
    assert.equal(scene.questions.length,5);
    for(const f of facts)assert(f.sentence.includes(f.value)&&f.sentence.includes(topic));
    const entries=catalog(scene,i);
    const pool=entries.map(({text},k)=>({id:k+1,text,source:'human',scope:'work',
      work:id,version:1,topic:'memo',recipients:[role],decisionStatus:'uncommitted',
      localPermission:true,expired:false,referenceStatus:'verified'}));
    const evidence=sorted(facts.map(f=>f.sentence),confirmation);
    for(const [j,input] of scene.questions.entries()){
      assert(!used.has(norm(input))&&input.includes(topic),input);
      used.add(norm(input));
      assert(facts.every(f=>!input.includes(f.value)));
      const keys=questions[j],canonical=keys.map(k=>facts[k].sentence);
      truth[confirmation(input).slice(0,10)]=canonical.map(s=>evidence.indexOf(s)+1).sort((a,b)=>a-b);
      const needs=keys.map(k=>entries.flatMap((o,n)=>o.keys.includes(k)?[n+1]:[]));
      const brief={work:id,input,topics:['memo'],notes:pool,required:[{id:'r',key:'言語',value:'日本語'}]};
      rows.push({scene:id,id:id+'-'+(j+1),kind:['single','pair','triple'][keys.length-1],
        brief,needs,canonical,answers:keys.map(k=>facts[k].value)});
    }
  }
  assert.equal(Object.keys(truth).length,100);
  assert.deepEqual(JSON.parse(file('independent.json')),{ids:truth,ambiguous:{}});
  return sorted(rows,t=>digest('alternatives/questions/'+t.brief.input));
}

// Independent enumeration by assigning a witness per field, then deduplicating
// and checking necessity. There is no mask reduction or token-cost pruning.
const order=(x,y)=>{
  for(let i=0;i<Math.min(x.length,y.length);i++)if(x[i]!==y[i])return x[i]-y[i];
  return x.length-y.length;
};
const cover=(groups,ids)=>groups.every(g=>g.some(n=>ids.includes(n)));
function candidates({brief,needs}){
  const unique=new Map();
  function visit(i,ids){
    if(i<needs.length){
      for(const n of needs[i])visit(i+1,ids.includes(n)?ids:[...ids,n]);
    }else if(!ids.some(n=>cover(needs,ids.filter(x=>x!==n)))){
      const chosen=[...ids].sort((a,b)=>a-b);
      unique.set(chosen.join(','),chosen);
    }
  }
  visit(0,[]);
  const reference=ids=>{
    const blocked=brief.notes.flatMap(n=>ids.includes(n.id)?[]:[n.id]);
    const plan=planContext({...brief,blocked},role,{maxBytes:4096,budget});
    assert.equal(plan.ok,true);
    const wire=JSON.parse(plan.prompt);
    assert.equal(wire.input,brief.input);
    assert.deepEqual(wire.required,brief.required);
    assert.deepEqual((wire.references??[]).map(r=>r.id),ids);
    assert.equal(plan.usage.used,Buffer.byteLength(plan.prompt));
    return {ids,plan};
  };
  const first=Array.from(new Set(needs.map(g=>g[0]))).sort((a,b)=>a-b);
  for(let i=first.length-1;i>=0;i--)if(cover(needs,first.filter((_,j)=>i!==j)))first.splice(i,1);
  const choices=[...unique.values()].sort((x,y)=>x.length-y.length||order(x,y)).map(reference);
  const initial=choices.find(c=>order(c.ids,first)===0);
  assert(initial);
  return {choices,initial,base:reference([]).plan.prompt};
}

export function build(){
  const strings=new Set();
  const entries=tasks().map(t=>{
    const cases=candidates(t);
    strings.add(cases.base);
    for(const {plan} of cases.choices)strings.add(plan.prompt);
    return {t,...cases};
  });
  return {entries,strings:[...strings]};
}

export function schedule({entries,strings},counts){
  const lookup=new Map();
  assert.equal(strings.length,counts.length);
  for(const [i,p] of strings.entries()){
    const {tokens,inputHash}=counts[i];
    assert.equal(inputHash,digest(p));
    assert(Number.isSafeInteger(tokens)&&tokens>0&&tokens<=4096);
    lookup.set(p,tokens);
  }
  const countTokens=s=>lookup.get(s);
  return entries.flatMap(({t,initial,choices},i)=>{
    const baseline=chosen=>({...requireSources(chosen.plan,t.needs),sourceIds:chosen.ids});
    const best=unit=>{
      const cost=unit==='bytes'?s=>Buffer.byteLength(s):countTokens;
      const opts={maxBytes:4096,budget:unit==='bytes'?budget:{unit,limit:4096,countTokens}};
      const gate=planSources(t.brief,role,t.needs,opts);
      const ref=choices.reduce((a,b)=>cost(b.plan.prompt)<cost(a.plan.prompt)?b:a);
      assert.equal(gate.status,'ready');
      assert.equal(gate.prompt,ref.plan.prompt);
      assert.equal(gate.usage.used,cost(gate.prompt));
      return gate;
    };
    const plans={first:baseline(initial),fewest:baseline(choices[0]),bytes:best('bytes'),tokens:best('tokens')};
    return methods.map((_,j)=>{
      const method=methods[(i+j)%methods.length],gate=plans[method];
      assert.equal(gate.status,'ready');
      const {sourceIds:ids,prompt}=gate;
      assert(cover(t.needs,ids));
      assert(ids.every(id=>!cover(t.needs,ids.filter(x=>x!==id))));
      return {t,method,gate,prompt,ids,bare:countTokens(prompt),alternatives:choices.length};
    });
  });
}

export function lock(design){
  const sources=['input.jsonl','independent.json','PROTOCOL.ja.md','plan.mjs','score.mjs',
    '../v1/blind.mjs','../v1/grade.mjs','../v1/score.mjs','../v1/run.mjs',
    '../../src/sources.js','../../src/citations.js','../../src/context.js','../../src/budget.js'];
  // The measurement predates the single-reference byte cap fix. Rebuild
  // every prompt with the current package and compare it with the recording.
  const archive={'plan.mjs':'original/plan.mjs.txt','../../src/sources.js':'original/sources.js.txt',
    '../../src/context.js':'original/context.js.txt'};
  return {files:Object.fromEntries(sources.map(p=>[p,digest(file(archive[p]??p))])),
    swift:digest(source('text')),meters:digest(cat(design.strings)),n:design.strings.length};
}
export function frozen(){
  const b=build();
  assert.deepEqual(lock(b),JSON.parse(file('design.json')));
  return b;
}
export const inputs=jobs=>cat(jobs.map(j=>j.prompt));
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const data=frozen();
  if(process.argv[2]==='meters')process.stdout.write(cat(data.strings));
  else if(process.argv[2]==='answers'){
    const jobs=schedule(data,records('counts'));
    assert.deepEqual(JSON.parse(file('schedule.json')),{
      meters:digest(file('counts.jsonl')),prompts:digest(inputs(jobs)),calls:jobs.length});
    process.stdout.write(inputs(jobs));
  }else throw new Error('Choose meters or answers');
}
