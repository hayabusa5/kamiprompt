import test from 'node:test';
import assert from 'node:assert/strict';
import kp from '../src/index.js';

const role='explore';
const note=(id,text,patch={})=>({id,text,source:'human',scope:'library',topic:'manual',
  recipients:[role],referenceStatus:'verified',decisionStatus:'uncommitted',localPermission:true,
  expired:false,...patch});
const state=(notes=[],patch={})=>({work:'local-name',version:4,input:'回答をください',topics:['manual'],notes,
  required:[{id:0,key:'length',value:'二行まで'}],
  choices:[{id:'a',key:'lang',value:'日本語'},{id:'b',key:'lang',value:'英語'}],
  adopted:['a'],rejected:['b'],questions:['根拠は何か'],vocabulary:['担当外'],...patch});
const bytes=(limit,reserve=0,opts={})=>({budget:{unit:'bytes',limit,reserve},...opts});
const tokens=(limit,countTokens,reserve=0)=>({budget:{unit:'tokens',limit,reserve,countTokens}});
const legacy=(s,format)=>{const r=kp.packContext(s,role);return format==='packet'?JSON.stringify(r.packet):r.prompt;};
const names=r=>r.audit.map(x=>x.reason);
const used=r=>r.audit.filter(a=>a.reason==='used').map(a=>a.id);

test('the single deliverable string includes the fixed projection, punctuation and escaping',()=>{
  const s=state([note(0,'辞書 "📘"\n\\'),note('0','別のメモ')],{goal:'表現を整える'});
  for(const format of ['packet','compact']){
    const exact=legacy(s,format), base=legacy({...s,notes:[]},format);
    const total=Buffer.byteLength(exact);
    const r=kp.planContext(s,role,bytes(total+17,17,{format}));
    assert.equal(r.ok,true);
    assert.equal(r.prompt,exact);
    assert(!('packet' in r));
    assert(!r.prompt.includes('担当外')&&!r.prompt.includes('英語'));
    assert.equal(r.prompt.includes('local-name'),format==='packet');
    assert.deepEqual(r.usage,{unit:'bytes',limit:total+17,reserve:17,base:Buffer.byteLength(base),used:total,remaining:0});
    assert.deepEqual(used(r),[0,'0']);
    const less=kp.planContext(s,role,bytes(total+16,17,{format}));
    assert.deepEqual(names(less),['used','inputBudget']);
    assert(less.usage.used<=total-1);
    const only=kp.planContext(s,role,bytes(Buffer.byteLength(base),0,{format}));
    assert.equal(only.prompt,base);
    assert.equal(only.referenceBytes,0);
    assert.equal(only.reason,'none');
    assert.deepEqual(names(only),['inputBudget','inputBudget']);
  }
});

test('a fixed part that cannot fit has no deliverable text and never calls a judge',async()=>{
  const s=state([note(1,'参照しない情報')]);
  const base=Buffer.byteLength(legacy({...s,notes:[]},'compact'));
  const options=bytes(base,1);
  const sync=kp.planContext(s,role,options);
  let calls=0;
  const asyncResult=await kp.selectPlan(()=>s,role,()=>{calls++;return true;},options);
  assert.deepEqual(asyncResult,sync);
  assert.equal(calls,0);
  assert.equal(sync.ok,false);
  assert.equal(sync.reason,'requiredTooLarge');
  assert.deepEqual(sync.usage,{unit:'bytes',limit:base,reserve:1,base,shortfall:1});
  for(const key of ['prompt','packet'])assert(!(key in sync));
  assert(!JSON.stringify(sync).includes('参照しない情報'));
  assert(!JSON.stringify(sync).includes('二行まで'));
  assert.deepEqual(names(sync),['inputBudget']);
  assert.equal(kp.planContext(s,role,bytes(0)).ok,false);
});

test('an oversized earlier reference is skipped without losing a later one',()=>{
  const small=note(3,'短い');
  const s=state([note(1,'長'.repeat(52)),note(2,'非公開',{localPermission:false}),small]);
  const exact=legacy(state([small]),'compact');
  const r=kp.planContext(s,role,bytes(Buffer.byteLength(exact)));
  assert.equal(r.prompt,exact);
  assert.deepEqual(names(r),['inputBudget','permission','used']);
  assert.equal(r.referenceBytes,Buffer.byteLength(JSON.stringify(JSON.parse(exact).references)));
  assert.deepEqual(names(kp.planContext(s,role,bytes(2048,0,{maxBytes:100}))),['budget','permission','used']);
});

test('a non-additive counter measures the entire JSON and never sees unapproved notes',()=>{
  const s=state([note(1,'first'),note(2,'second'),note(3,'third'),note(4,'private',{expired:true})]);
  const counts={'':15,'1':22,'2':19,'2,3':17};
  const seen=[];
  function measure(payload) {
    const p=JSON.parse(payload);
    assert.deepEqual(p.required,s.required);
    assert(!payload.includes('private'));
    const ids=(p.references??[]).map(n=>n.id).join(',');
    seen.push(ids);
    return counts[ids];
  }
  const r=kp.planContext(s,role,tokens(24,measure,4));
  assert.deepEqual(used(r),[2,3]);
  assert.deepEqual(seen,['','1','2','2,3']);
  assert.equal(r.usage.used,17);
  assert.equal(r.usage.remaining,3);
  assert.equal(r.usage.used,measure(r.prompt));
  assert.equal(kp.planContext(s,role,tokens(10,measure)).reason,'requiredTooLarge');
});

test('planContext drops optional references expiring at the end of measurement',()=>{
  for(const format of ['compact','packet']) {
    const s=state([note(1,'期限付きの情報',{expiresAt:12}),note(2,'期限なし')]);
    const expected=legacy(state([]),format);
    let now=10, calls=0;
    const count=wire=>{
      calls++;
      // Simulate a slow tokenizer finishing the second trial at the boundary.
      if(JSON.parse(wire).references?.length===2)now=12;
      return wire.length;
    };
    const r=kp.planContext(s,role,{...tokens(2048,count,16),format,clock:()=>now});
    assert.equal(calls,3);
    assert.equal(r.ok,true);
    assert.equal(r.reason,'stale');
    assert.equal(r.prompt,expected);
    assert.equal(r.referenceBytes,0);
    assert.deepEqual(names(r),['stale','stale']);
    assert.equal(r.usage.used,r.usage.base);
    assert.equal(r.usage.used,expected.length);
    assert.equal(r.usage.remaining,2048-16-expected.length);
    assert(!JSON.stringify(r).includes('期限付きの情報'));
    assert.deepEqual(kp.checkCitations(r,{text:'答え',evidence:[1]}),{status:'invalid',reason:'plan'});
  }
});

test('only used deadlines affect a synchronous byte plan',()=>{
  const s=state([note(1,'残す',{expiresAt:13}),note(2,'件数外',{expiresAt:12})]);
  for(const [end,reason] of [[12,'selected'],[13,'stale']]){
    let reads=0;
    const r=kp.planContext(s,role,bytes(1024,0,{clock:()=>reads++?end:10,maxItems:1}));
    assert.equal(r.reason,reason);
    assert.equal(r.usage.used,Buffer.byteLength(r.prompt));
    assert.equal(JSON.parse(r.prompt).references?.[0]?.id,end===12?1:undefined);
    assert(!r.prompt.includes('expiresAt'));
  }
});

test('ill-typed budgets fail closed before a judge can run',async()=>{
  const val=bytes(10).budget;
  const s=state([note(1,'資料')]);
  let calls=0;
  for(const opts of [undefined,{}, {budget:null}, {budget:[]},{budget:{limit:10}},
    {budget:{...val,limt:20}},bytes(-1),bytes(8,9),bytes(0.5),bytes(1,-1),bytes(Number.MAX_SAFE_INTEGER+1),
    bytes(8,0,{format:'short'}),tokens(8),tokens(8,'bad'),tokens(8,()=>NaN),tokens(8,()=>-1),
    tokens(8,()=>0.2),tokens(8,()=>Infinity),tokens(8,()=>Number.MAX_SAFE_INTEGER+1),tokens(8,()=>Promise.resolve(1)),
    {budget:{...val,countTokens:()=>2}}]){
    assert.throws(()=>kp.planContext(s,role,opts));
    await assert.rejects(kp.selectPlan(()=>s,role,()=>{calls++;return true;},opts));
  }
  assert.equal(calls,0);
  assert.throws(()=>kp.packContext(s,role,bytes(8)));
  await assert.rejects(kp.selectContext(()=>s,role,()=>true,bytes(10)));
});

test('no optional note survives a late version change, a failed judge, or a cancellation',async()=>{
  let s=state([note(1,'one'),note(2,'two')]);
  const r=await kp.selectPlan(()=>s,role,()=>{s=state(s.notes,{version:5,input:'新しい依頼'});return true;},bytes(1024));
  assert.equal(r.reason,'stale');
  assert.equal(r.judged,1);
  assert.deepEqual(used(r),[]);
  assert.equal(JSON.parse(r.prompt).input,'新しい依頼');
  const overflow=await kp.selectPlan(()=>s,role,()=>{s={...s,input:'x'.repeat(2048)};return true;},bytes(1024));
  assert.equal(overflow.ok,false);
  assert.equal(overflow.reason,'requiredTooLarge');
  assert(!('prompt' in overflow));
  s=state([note(1,'one'),note(2,'two')]);
  const failed=await kp.selectPlan(()=>s,role,()=>{throw Error('judge');},bytes(1024));
  assert.equal(failed.reason,'unavailable');
  assert.deepEqual(used(failed),[]);
  const ctrl=new AbortController();
  const cancelled=await kp.selectPlan(()=>s,role,()=>{ctrl.abort();return true;},bytes(1024,0,{signal:ctrl.signal}));
  assert.equal(cancelled.reason,'aborted');
  assert.deepEqual(used(cancelled),[]);
  const yes=await kp.selectPlan(()=>s,role,x=>x.memo==='two',bytes(1024));
  assert.deepEqual(names(yes),['irrelevant','used']);
  assert.equal(yes.prompt,legacy({...s,notes:[s.notes[1]]},'compact'));
});

test('byte budget accepts omitted optionals expanded as undefined but rejects null',()=>{
  const s=state([]);
  const r=kp.planContext(s,role,{budget:{unit:'bytes',limit:512,reserve:undefined,countTokens:undefined}});
  assert.deepEqual(r,kp.planContext(s,role,bytes(512)));
  assert.throws(()=>kp.planContext(s,role,bytes(512,null)));
});

test('selectPlan checks for revocation, expiry or abort during final token counting',async()=>{
  for(const event of ['success','change','expiry','abort']) {
    const ctrl=new AbortController();
    let s=state([note(1,'local',{expiresAt:12})]), now=10, measured=0;
    const count=prompt=>{
      if(JSON.parse(prompt).references) {
        measured++;
        if(event==='abort')ctrl.abort();
        if(event==='expiry')now=12;
        if(event==='change')s={...s,blocked:[1],revision:1};
      }
      return prompt.length;
    };
    const r=await kp.selectPlan(()=>s,role,()=>true,{...tokens(1024,count),signal:ctrl.signal,clock:()=>now});
    assert.equal(measured,1);
    assert.equal(r.ok,true);
    assert.equal(r.usage.used,r.prompt.length);
    assert.equal(r.reason,event==='success'?'selected':event==='abort'?'aborted':'stale');
    assert.deepEqual(used(r),event==='success'?[1]:[]);
    assert.equal(r.prompt.includes('local'),event==='success');
  }
});
