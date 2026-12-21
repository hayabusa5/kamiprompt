import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planSources,planContext} from '../src/index.js';

const note=(id,text,overrides={})=>({id,text,source:'human',scope:'library',topic:'hours',
  recipients:['answer'],referenceStatus:'verified',localPermission:true,expired:false,
  decisionStatus:'uncommitted',...overrides});
const host=(notes,changes={})=>({work:'shop',input:'何時にどこで？',topics:['hours'],notes,
  required:[{id:'h',key:'形式',value:'一文'}],...changes});
const opts={budget:{unit:'bytes',limit:4096}};
const run=(s,groups,options=opts)=>planSources(s,'answer',groups,options);
const sample=host([note(1,'午前八時'),note(2,'青い門'),note(3,'午前八時に青い門')]);

test('an ineligible oversized copy cannot suppress a short source at the byte boundary',()=>{
  const s=host([note(1,'a'+' '.repeat(40)),note(2,'a')]);
  const exact=Buffer.byteLength(JSON.stringify([{id:2,source:'human',text:'a'}]));
  for(const maxBytes of [exact,exact+1,exact+39]){
    const settings={...opts,maxBytes};
    const general=planContext(s,'answer',settings);
    assert.deepEqual(general.audit.map(n=>n.reason),['budget','used']);
    for(const groups of [[[1,2]],[[2]],[[1,2],[2,2]]]){
      const result=run(s,groups,settings);
      assert.equal(result.status,'ready');
      assert.deepEqual(result.sourceIds,[2]);
      assert.equal(result.prompt,general.prompt);
    }
    assert.deepEqual(run(s,[[1]],settings),{status:'blocked',reason:'noFit'});
    assert.deepEqual(run(s,[[1,99,99]],settings),{status:'blocked',reason:'noFit',unknownIds:[99]});
    assert.deepEqual(run(s,[[1],[3]],settings),{status:'missing',missing:[1],unknownIds:[3]});
  }
  assert.equal(run(s,[[1,2]],{...opts,maxBytes:exact-1}).reason,'noFit');
  // Once both fit individually, the first permitted ID is canonical.
  assert.deepEqual(run(s,[[1,2]],{...opts,maxBytes:exact+40}).sourceIds,[1]);
  assert.equal(run(s,[[2]],{...opts,maxBytes:exact+40}).status,'missing');
  assert.throws(()=>run({...s,unexpected:()=>1},[[2]]),TypeError);
});

test('sizing never removes the authority of a conflicting or rejected record',()=>{
  const a=note(1,'a'+' '.repeat(80),{factKey:'time'});
  const b=note(2,'a',{factKey:'time'});
  const conflicting=note(3,'late'+' '.repeat(80),{factKey:'time'});
  const settings={...opts,maxBytes:40,conflictPolicy:'omit'};
  assert.deepEqual(run(host([a,b]),[[1,2]],settings).sourceIds,[2]);
  for(const s of [host([a,b,conflicting]),host([{...a,decisionStatus:'rejected'},b])]){
    assert.deepEqual(run(s,[[1,2]],settings),{status:'missing',missing:[0],unknownIds:[]});
  }
  const tooLarge=Array.from({length:13},(_,i)=>note(i+5,'large-'+i+'x'.repeat(80)));
  const selected=run(host([...tooLarge,b]),[[2,...tooLarge.map(x=>x.id)]],settings);
  assert.deepEqual(selected.sourceIds,[2]);
});

test('the source example cites every required field at its exact limit',async()=>{
  const {answer}=await import('../examples/sources.cjs');
  let calls=0;
  const generate=async wire=>{
    calls++;
    assert.equal(Buffer.byteLength(wire),268);
    return {text:'中央ホールで午前九時からです。',evidence:['doc2','doc1']};
  };
  assert.equal((await answer(generate,{paused:['doc3'],limit:279})).reason,'noFit');
  assert.equal(calls,0);
  assert.equal((await answer(generate,{paused:['doc3'],limit:280})).status,'cited');
  assert.equal(calls,1);
});

test('a different set beats deletion-only and can fit where a greedy prefix fails',()=>{
  for(const format of ['compact','packet']){
    const full={...opts,format};
    const groups=[[1,3],[2,3]];
    const best=run(sample,groups,full);
    assert.equal(best.status,'ready');
    assert.deepEqual(best.sourceIds,[3]);
    const packet=JSON.parse(best.prompt);
    assert.deepEqual(packet.required,sample.required);
    assert.equal(best.referenceBytes,Buffer.byteLength(JSON.stringify(packet.references)));
    assert.equal(best.usage.used,Buffer.byteLength(best.prompt));
    const exact={...full,budget:{unit:'bytes',limit:best.usage.used+21,reserve:21}};
    assert.deepEqual(JSON.parse(planContext(sample,'answer',exact).prompt).references.map(n=>n.id),[1]);
    assert.equal(run(sample,groups,exact).usage.remaining,0);
    assert.deepEqual(run(sample,groups,{...exact,budget:{...exact.budget,reserve:22}}),
      {status:'blocked',reason:'noFit'});
    assert.deepEqual(best.check({text:'OK',evidence:[3]}),{status:'cited',text:'OK',evidence:[3]});
    assert.deepEqual(best.check({text:'wrong source',evidence:[1,2]}),{status:'invalid',reason:'unknown'});
  }
});

test('choose by full measured cost, then cardinality, then candidate position',()=>{
  const long=host([note('b','ab'),note('a','cd'),note(7,'大'.repeat(100))]);
  const groups=[['a','b',7],[7,'a','b']];
  assert.deepEqual(run(long,groups).sourceIds,['b']);
  assert.deepEqual(run(long,[['b',7],[7,'a']]).sourceIds,['b','a']);
  const cap={...opts,maxItems:1};
  assert.deepEqual(run(long,[['b',7],[7,'a']],cap).sourceIds,[7]);
  const fixedCost={budget:{unit:'tokens',limit:100,countTokens:()=>20}};
  assert.deepEqual(run(long,[['b',7],[7,'a']],fixedCost).sourceIds,[7]);
  assert.deepEqual(run(long,groups,fixedCost).sourceIds,['b']);
  assert.equal(run(long,[[7]],{...opts,maxBytes:9}).reason,'noFit');
  assert.equal(run(long,[['b']],{...opts,maxItems:0}).reason,'noFit');
  assert.deepEqual(run(long,[['b','unknown',9],[7,'unknown']],cap),
    {status:'blocked',reason:'noFit',unknownIds:['unknown',9]});
});

test('a non-monotone counter sees the full irredundant covers, never a partial one',()=>{
  const seen=[];
  const budget={unit:'tokens',limit:12,reserve:2,countTokens:wire=>{
    const key=(JSON.parse(wire).references??[]).map(n=>n.id).join();
    seen.push(key);
    return new Map([['',8],['1,2',9],['3',10]]).get(key);
  }};
  const out=run(sample,[[1,3],[2,3]],{budget});
  assert.equal(out.usage.used,9);
  assert.equal(out.usage.remaining,1);
  assert.deepEqual(out.sourceIds,[1,2]);
  assert.deepEqual(seen.sort(),['','1,2','3']);
  assert.throws(()=>run(sample,[[1]],{budget:{...budget,countTokens:()=>NaN}}),TypeError);
  const over=run(sample,[[1]],{budget:{...budget,limit:9,countTokens:()=>8}});
  assert.equal(over.reason,'requiredTooLarge');
  assert.equal(over.usage.shortfall,1);
  assert(!('prompt' in over));
  assert.throws(()=>run(sample,[[1]],{...opts,searchLimit:1}),TypeError);
});

test('permissions, rejection history, conflicts and normalized copies precede source reduction',()=>{
  const notes=[note(1,'private',{localPermission:false}),note(2,'allowed'),
    note(3,'old',{expired:true}),note(4,'removed',{decisionStatus:'rejected'}),
    note(5,'removed '),note(6,'wrong role',{recipients:['staff']}),
    note(7,'open',{factKey:'time'}),note(8,'closed',{factKey:'time'}),note(9,' allowed '),
    note(10,'paused'),note(11,'wrong version',{scope:'work',work:'shop',version:0})];
  const s=host(notes,{blocked:[10]});
  const groups=[[1,2,3],[],[4,5],[6],[7],[9],[10],[11],['2',99,99]];
  const out=run(s,groups,{...opts,conflictPolicy:'omit'});
  assert.deepEqual(out,{status:'missing',missing:[1,2,3,4,5,6,7,8],unknownIds:['2',99]});
  const clean=run(s,[[1,2],[2]],{...opts,conflictPolicy:'omit'});
  assert.deepEqual(clean.sourceIds,[2]);
  assert.deepEqual(JSON.parse(clean.prompt).references,[{id:2,text:'allowed',source:'human'}]);
  for(const bad of [null,[],[null],[1],[[1,null]],[[' ']],new Array(3),[new Array(1)]])
    assert.deepEqual(run(s,bad),{status:'invalid',reason:'groups'});
});

test('free alternatives are bounded after forcing, and repeated groups are harmless',()=>{
  const ids=Array.from({length:15},(_,i)=>i+1);
  const s=host(ids.map(id=>note(id,'n'+id)));
  const many={...opts,maxBytes:4096,maxItems:16};
  assert.deepEqual(run(s,[ids],many),{status:'blocked',reason:'tooManyCandidates'});
  assert.deepEqual(run(s,[ids,...ids.map(x=>[x,x])],many).sourceIds,ids);
  assert.deepEqual(run(s,[ids,[15]],many).sourceIds,[15]);
  assert.deepEqual(run(s,[ids.slice(0,12)],many).sourceIds,[1]);
  assert.deepEqual(run(s,[[2,2],[2,2]],many).sourceIds,[2]);
});

test('an expiry or host change during measurement releases no prompt',()=>{
  let now=1;
  const s=host([note(1,'weekly',{expiresAt:2})]);
  const budget={unit:'tokens',limit:10,countTokens:()=>{now++;return 1;}};
  assert.deepEqual(run(s,[[1]],{budget,clock:()=>now}),{status:'blocked',reason:'stale'});
  assert.deepEqual(run(s,[[1]],{budget:{...budget,countTokens:()=>{s.revision=2;return 1;}},clock:()=>1}),
    {status:'blocked',reason:'stale'});
  const group=[[1,2],[2,3]];
  const r=run(sample,group);
  group.length=0;
  r.sourceIds.length=0;
  assert.equal(r.check({text:'ok',evidence:[2]}).status,'cited');
});
