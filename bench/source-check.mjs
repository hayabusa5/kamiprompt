// Independent finite reference implementation. Enumerate the full powerset
// before any reduction, serialize from scratch, then sort feasible solutions.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {planSources,packContext} from '../src/index.js';
import {lines,trials,digest} from './v1/cases.mjs';
import {strings} from './v1/stress.mjs';
import {schedule} from './groups100/plan.mjs';
import {columns} from './groups100/policies.mjs';
import {role,base} from './v1/run.mjs';

function oracle(brief,groups,opts){
  const {budget:{limit,reserve,countTokens},format,maxItems,maxBytes}=opts;
  const cost=countTokens??Buffer.byteLength;
  const {input,required,notes}=brief;
  const core=format==='packet'?
    {work:'oracle',version:1,goal:input,input,required,selected:[]}:
    {input,required};
  const header=cost(JSON.stringify(core)),available=limit-reserve;
  if(header>available)return {status:'blocked',reason:'requiredTooLarge',shortfall:header-available};
  const subsets=[[]];
  notes.forEach((_,i)=>subsets.push(...subsets.map(xs=>[...xs,i])));
  const covers=xs=>groups.every(g=>xs.some(i=>g.includes(notes[i].id)));
  const solutions=[];
  for(const xs of subsets){
    if(xs.length>maxItems||!covers(xs))continue;
    if(xs.some(i=>covers(xs.filter(j=>j!==i))))continue;
    const references=xs.map(i=>({id:notes[i].id,source:'human',text:notes[i].text}));
    const refBytes=Buffer.byteLength(JSON.stringify(references));
    if(refBytes>maxBytes)continue;
    const prompt=JSON.stringify({...core,references});
    const used=cost(prompt);
    if(used>available)continue;
    solutions.push({prompt,used,xs,refBytes,ids:references.map(n=>n.id)});
  }
  solutions.sort((a,b)=>{
    const costOrder=a.used-b.used||a.xs.length-b.xs.length;
    if(costOrder)return costOrder;
    for(let j=0;j<a.xs.length;j++)if(a.xs[j]!==b.xs[j])return a.xs[j]-b.xs[j];
    return 0;
  });
  return solutions.length?{status:'ready',...solutions[0]}:{status:'blocked',reason:'noFit'};
}
// A numerical test only. Treat every member of each recorded shortlist as
// interchangeable. This is deliberately *not* a factual alternative index.
export function replayMeters(){
  const totals={strings:0,lists:0,different:0,strict:0,bytesChoiceTokens:0,tokenChoiceTokens:0};
  for(const split of ['dev','holdout']){
    const samples=lines(split+'-meters.jsonl'),prompts=strings(split),cost=new Map();
    assert.equal(prompts.length,samples.length);
    prompts.forEach((text,i)=>{
      assert.equal(samples[i].inputHash,digest(text));
      cost.set(text,samples[i].tokens);
    });
    totals.strings+=cost.size;
    for(const {brief} of trials(split))for(const searchMode of ['bm25','coverage']){
      const p=packContext(brief,role,{searchMode,searchLimit:4,maxBytes:8192});
      const {references=[],...core}=JSON.parse(p.prompt);
      if(references.length<2)continue;
      const ids=references.map(r=>r.id);
      const notes=ids.map(id=>brief.notes.find(n=>n.id===id));
      const opts={maxBytes:8192,budget:{unit:'bytes',limit:8192}};
      const bytes=planSources({...brief,notes},role,[ids],opts);
      const tokens=planSources({...brief,notes},role,[ids],{...opts,budget:{
        unit:'tokens',limit:8192,countTokens:wire=>cost.get(wire)}});
      const wires=references.map(r=>JSON.stringify({...core,references:[r]}));
      assert(wires.every(wire=>cost.has(wire)));
      const minimum=measure=>wires.find(s=>measure(s)===Math.min(...wires.map(x=>measure(x))));
      assert.equal(bytes.prompt,minimum(Buffer.byteLength));
      assert.equal(tokens.prompt,minimum(wire=>cost.get(wire)));
      assert.equal(tokens.usage.used,cost.get(tokens.prompt));
      totals.lists++;
      totals.different+=Number(bytes.prompt!==tokens.prompt);
      totals.strict+=Number(cost.get(bytes.prompt)>tokens.usage.used);
      totals.bytesChoiceTokens+=cost.get(bytes.prompt);
      totals.tokenChoiceTokens+=tokens.usage.used;
    }
  }
  assert(totals.strict>0);
  assert(totals.bytesChoiceTokens>totals.tokenChoiceTokens);
  return totals;
}
// Exercise policy before subset selection. One field accepts either copy of
// a fact. A conflicting fact is never a substitute, even if it is too long.
export function policyBoundaries(){
  let trials=0;
  for(const [short,other] of [['a','a'+' '.repeat(40)],['あ い',' あ　　い '],
    ['É','E\u0301'],['雨','\n雨\t'],['1',' 1 ']]){
    const note=(id,text,extra={})=>({id,text,source:'human',scope:'library',topic:'time',
      factKey:'when',recipients:[role],expired:false,localPermission:true,
      referenceStatus:'verified',decisionStatus:'uncommitted',...extra});
    const wireBytes=n=>Buffer.byteLength(JSON.stringify([{id:n.id,source:'human',text:n.text}]));
    for(const reverse of [false,true])for(const mode of ['allow','conflict','private','reject']){
      const a=note(1,other),b=note(2,short);
      const copies=reverse?[b,a]:[a,b];
      const notes=copies.slice();
      if(mode==='reject')notes.push(note(3,short,{decisionStatus:'rejected'}));
      if(mode==='conflict'||mode==='private')
        notes.push(note(3,'?'.repeat(120),{localPermission:mode!=='private'}));
      const brief={work:'limit',input:'when?',topics:['time'],notes};
      for(const bound of [wireBytes(a),wireBytes(b)])for(const delta of [-1,0,1]){
        const maxBytes=bound+delta;
        const opts={budget:{unit:'bytes',limit:1024},maxBytes,conflictPolicy:'omit'};
        const expected=copies.find(n=>wireBytes(n)<=maxBytes);
        const r=planSources(brief,role,[[1,2]],opts);
        if(mode==='reject'||mode==='conflict')assert.equal(r.status,'missing');
        else if(!expected)assert.equal(r.reason,'noFit');
        else{
          assert.deepEqual(r.sourceIds,[expected.id]);
          assert.equal(r.referenceBytes,wireBytes(expected));
          assert.equal(r.prompt,packContext(brief,role,{maxBytes,conflictPolicy:'omit'}).prompt);
        }
        trials++;
      }
    }
  }
  return trials;
}
export function verifySources(){
  let seed=0x718235;
  const n=max=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/2**32*max);};
  const totals={ready:0,requiredTooLarge:0,noFit:0};
  for(let trial=0;trial<4096;trial++){
    const notes=Array.from({length:2+n(6)},(_,i)=>({
      id:i%2===0?i/2:String((i-1)/2),text:i+' '+['東','☀','😀','"','\\','a\nb'][n(6)].repeat(1+n(9)),
      source:'human',scope:'library',topic:'topic',recipients:[role],localPermission:true,
      expired:false,referenceStatus:'verified',decisionStatus:'uncommitted'}));
    const brief={work:'oracle',input:'営業時間と場所',required:[{id:1,key:'k',value:'日本語'}],
      topics:['topic'],notes};
    const groups=Array.from({length:1+n(5)},()=>
      Array.from({length:1+n(5)},()=>notes[n(notes.length)].id));
    const reserve=n(19),format=trial%2?'packet':'compact';
    const budget=trial%4<2?{unit:'bytes',reserve,limit:reserve+n(500)}:
      {unit:'tokens',reserve,limit:reserve+n(140),countTokens:s=>(Buffer.byteLength(s)*7)%113};
    const opts={format,budget,maxBytes:n(450),maxItems:n(7)};
    const expected=oracle(brief,groups,opts),actual=planSources(brief,role,groups,opts);
    assert.equal(actual.status,expected.status,'trial '+trial);
    if(actual.status==='ready'){
      assert.equal(actual.prompt,expected.prompt);
      assert.deepEqual(actual.sourceIds,expected.ids);
      assert.equal(actual.referenceBytes,expected.refBytes);
      assert.equal(actual.usage.used,expected.used);
      assert.equal(actual.usage.used+reserve+actual.usage.remaining,budget.limit);
      assert.equal(actual.check({text:'ok',evidence:actual.sourceIds}).status,'cited');
      totals.ready++;
    }else{
      assert(!('prompt' in actual));
      assert.equal(actual.reason,expected.reason);
      if(actual.reason==='requiredTooLarge')assert.equal(actual.usage.shortfall,expected.shortfall);
      totals[actual.reason]++;
    }
  }
  assert(Object.values(totals).every(x=>x>0));

  // No catalog alternative exists in this dataset. Verify the application
  // reproduces exactly the 60 recorded wire inputs and 40 abstentions.
  let sent=0,skipped=0;
  for(const {method,t,prompt,send} of schedule()){
    if(method!=='index')continue;
    const plan=planSources(t.brief,role,columns(t.wanted,t.catalog),{budget:base.budget});
    if(send){
      assert.equal(plan.status,'ready');
      assert.equal(plan.prompt,prompt);
      sent++;
    }else{
      assert.equal(plan.status,'missing');
      assert(!('prompt' in plan));
      skipped++;
    }
  }
  assert.deepEqual([sent,skipped],[60,40]);
  return {...totals,sent,skipped};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  console.log('4,096 exact source selections and 100 indexed questions verified',verifySources());
  console.log('Source policy and single-reference size boundaries verified',policyBoundaries());
  console.log('Recorded token arithmetic, synthetic alternatives only',replayMeters());
}
