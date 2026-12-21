import assert from 'node:assert/strict';
import test from 'node:test';
import {checkCitations,requireSources,planContext,packContext,selectPlan} from '../src/index.js';
const note=(id,text,extra={})=>({id,text,source:'human',topic:'t',scope:'library',recipients:['reader'],
  localPermission:true,referenceStatus:'verified',decisionStatus:'uncommitted',expired:false,...extra});
const brief={work:'x',input:'What is open?',topics:['t'],notes:[
  note(1,'open'),note('1','in the evening'),note(2,'not approved',{localPermission:false}),
  note(3,'other reader',{recipients:['other']}),note(4,'too late',{expired:true}),note(5,'reserve')
]};
const opts={budget:{unit:'bytes',limit:800},maxItems:2};
const plan=planContext(brief,'reader',opts);
const text='a private response';
const answer=evidence=>({text,evidence});

test('cited output has only the submitted text and a fresh, type-sensitive ID sequence',()=>{
  for(const format of ['compact','packet']){
    const x=planContext(brief,'reader',{...opts,format});
    const reply=answer(['1',1]),checked=checkCitations(x,reply);
    assert.deepEqual(checked,{status:'cited',text,evidence:['1',1]});
    reply.evidence.reverse();
    assert.deepEqual(checked.evidence,['1',1]);
    assert.equal(checkCitations(x,answer([1])).status,'cited');
  }
  const other=planContext({...brief,notes:[note(1,'A')]},'reader',opts);
  assert.equal(checkCitations(other,answer(['1'])).reason,'unknown');
});

test('each group needs one cited source and one source can satisfy several groups',()=>{
  const either=requireSources(plan,[[1,'1'],[1],['1',1,1]]);
  assert.equal(either.status,'ready');
  assert.equal(either.prompt,plan.prompt);
  assert.deepEqual(either.check(answer([1])),{status:'cited',...answer([1])});
  assert.deepEqual(either.check(answer(['1'])),{status:'missing',missing:[1]});
  const separate=requireSources(plan,[[1],['1']]);
  assert.deepEqual(separate.check(answer([1])),{status:'missing',missing:[1]});
  assert.deepEqual(separate.check(answer(['1',1])),{status:'cited',...answer(['1',1])});
});
test('missing or unauthorized references suppress the prompt and all answer text',()=>{
  const gap=requireSources(plan,[[1],[],[3],['1'],[2,4,5]]);
  assert.deepEqual(gap,{status:'missing',missing:[1,2,4]});
  const none=planContext({...brief,notes:[]},'reader',opts);
  assert.deepEqual(requireSources(none,[[1],['1']]),{status:'missing',missing:[0,1]});
  const under=planContext(brief,'reader',{budget:{unit:'bytes',limit:plan.usage.base}});
  assert(under.ok);
  assert.deepEqual(requireSources(under,[[1]]),{status:'missing',missing:[0]});
});
test('invalid plans and malformed group options fail closed even after a valid first alternative',async()=>{
  const stopped=await selectPlan(()=>brief,'reader',()=>{throw Error('offline');},opts);
  const over=planContext(brief,'reader',{budget:{unit:'bytes',limit:1}});
  for(const x of [null,undefined,{},stopped,over,packContext(brief,'reader'),{...plan,prompt:'{}'}])
    assert.deepEqual(requireSources(x,[[1]]),{status:'invalid',reason:'plan'});
  for(const groups of [null,undefined,[],[1],[[1,null]],[[1,' ']],[[2**54]],[new Array(1)],new Array(1),[[3],[false]]])
    assert.deepEqual(requireSources(plan,groups),{status:'invalid',reason:'groups'});
});
test('the checker stays bound to the original plan and groups, including after awaited work',async()=>{
  const original={...plan};
  const groups=[[1],['1']];
  const bound=requireSources(original,groups);
  groups[1][0]=1;
  groups.shift();
  original.prompt='{}';
  const check=bound.check;
  await Promise.resolve();
  assert(Object.isFrozen(bound));
  assert.equal(bound.prompt,plan.prompt);
  assert.deepEqual(check(answer([1])),{status:'missing',missing:[1]});
  assert.deepEqual(check(answer([])),{status:'abstain'});
  assert.deepEqual(check(answer([3])),{status:'invalid',reason:'unknown'});
  assert.deepEqual(check(answer([1,1])),{status:'invalid',reason:'duplicate'});
  assert.deepEqual(check({text,evidence:[1,'1'],other:0}),{status:'invalid',reason:'answer'});
  assert.equal(check(answer([1,'1'])).status,'cited');
});
test('no evidence suppresses even a confident answer, with or without sent notes',()=>{
  const empty=planContext({...brief,notes:[]},'reader',opts);
  for(const p of [plan,empty])assert.deepEqual(checkCitations(p,answer([])),{status:'abstain'});
  assert.deepEqual(checkCitations(empty,answer([1])),{status:'invalid',reason:'unknown'});
});
test('blocked, omitted, invented and repeated citations never return the answer',()=>{
  for(const id of [2,3,4,5,'absent','__proto__','constructor'])
    assert.deepEqual(checkCitations(plan,answer([1,id])),{status:'invalid',reason:'unknown'});
  for(const refs of [[1,1],['1',1,'1']])
    assert.deepEqual(checkCitations(plan,answer(refs)),{status:'invalid',reason:'duplicate'});
});
test('malformed output is distinct from abstention',()=>{
  const bad=[undefined,[],null,1,{},answer(undefined),answer({}),answer('1'),
    {text:'',evidence:[]},{text:' ',evidence:[1]},{...answer([]),failure:'error'},Object.create(answer([1])),
    ...[false,null,{},[],2**56,' ',1.1,NaN].map(id=>answer([id])),answer(new Array(1))];
  for(const x of bad)assert.deepEqual(checkCitations(plan,x),{status:'invalid',reason:'answer'});
});
test('a failed, unmeasured or inconsistent request must not be treated as an empty result',async()=>{
  const bad=[null,undefined,{},packContext(brief,'reader'),{...plan,prompt:'{'},{...plan,referenceBytes:0},
    {...plan,reason:'none'},{...plan,prompt:'{}'},planContext(brief,'reader',{budget:{unit:'bytes',limit:0}}),
    await selectPlan(()=>brief,'reader',()=>{throw Error('offline');},opts)];
  for(const p of bad)for(const ids of [[],[1]])
    assert.deepEqual(checkCitations(p,answer(ids)),{status:'invalid',reason:'plan'});
});
test('permission is checked against the sent references, not the audit or the candidate pool',async()=>{
  const result=await selectPlan(()=>brief,'reader',({memo})=>memo==='reserve',opts);
  assert.equal(checkCitations(result,answer([5])).status,'cited');
  assert.equal(checkCitations(result,answer([1])).reason,'unknown');
});
