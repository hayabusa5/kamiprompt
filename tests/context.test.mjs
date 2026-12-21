import test from 'node:test';
import assert from 'node:assert/strict';
import kp from '../src/index.js';
import old from '../src/kamiprompt.js';

const R='write';
function note(id, changes={}) {
  return {id,source:'verified',scope:'work',work:'p',version:2,
    recipients:[R],topic:'通知',text:'参考'+id,referenceStatus:'verified',
    localPermission:true,expired:false,decisionStatus:'uncommitted',...changes};
}
function state(notes=[],extra={}) {
  return {work:'p',version:2,input:'通知はいつ？',topics:['通知'],notes,
    required:[{id:'r',key:'形式',value:'必ず日本語'}],
    choices:[{id:'a',key:'発信',value:'明日'},{id:'b',key:'対象',value:'特別な人'}],
    adopted:['a','b'],rejected:['b'],...extra};
}
const ids=r=>(r.packet.references??[]).map(n=>n.id);
const read=s=>()=>s;
const all={mode:'all'};

test('root retains every v0.1 export by identity and a fresh minimal brief is usable',()=>{
  for(const k of Object.keys(old)) assert.equal(kp[k],old[k]);
  const {prompt,packet}=kp.packContext({work:'a',input:'短い依頼'},R);
  assert.deepEqual(JSON.parse(prompt),{input:'短い依頼'});
  assert.equal(packet.version,1);
});

test('no optional budget can erase confirmed facts or resurrect a rejected choice',()=>{
  const s=state([note(1)],{goal:'明日に向けて整える',questions:['相談'],token:'秘密'});
  for(const opts of [{maxBytes:0},{maxItems:0},{maxBytes:12}]) {
    const r=kp.packContext(s,R,opts), b=JSON.parse(r.prompt);
    assert.equal(r.referenceBytes,0);
    assert.deepEqual(ids(r),[]);
    assert.deepEqual(b.required,s.required);
    assert.deepEqual(b.selected,[s.choices[0]]);
    assert.equal(b.goal,s.goal);
    assert.equal(b.input,s.input);
    assert(!r.prompt.includes('秘密') && !r.prompt.includes('相談'));
  }
});

test('role projections expose only own fields and reviewed original text',()=>{
  const s=state([note(1),note(2,{recipients:['explore','predict'],why:'hidden'}),note(3,{recipients:['__proto__']})],
    {vocabulary:['予測'],questions:['探索'],supplement:'統合'});
  for(const r of old.roles) {
    const a=kp.packContext(s,r);
    assert.deepEqual(a.packet,old.project({...s,goal:s.input},r));
    assert(!JSON.stringify(a.packet).includes('hidden'));
  }
  assert.deepEqual(ids(kp.packContext(s,'__proto__')),[3]);
  assert.deepEqual(ids(kp.packContext(s,'review')),[]);
  assert.deepEqual(ids(kp.packContext(s,R)),[1]);
});

test('host denies a note before any model call, even if the text asks to override it',async()=>{
  const denied=[
    [{source:'generated'},'unverified'],[{referenceStatus:null},'unverified'],
    [{version:1},'revision'],[{work:'other'},'scope'],[{scope:'library'},'scope'],
    [{scope:'other'},'scope'],[{recipients:'write'},'recipient'],[{recipients:['read']},'recipient'],
    [{recipients:[null,R]},'recipient'],[{topic:'通知書'},'topic'],[{text:' '},'empty'],
    [{localPermission:undefined},'permission'],[{localPermission:'true'},'permission'],
    [{expired:true},'expired'],[{expired:undefined},'expired'],[{expiresAt:'100'},'expired'],
    [{expiresAt:100},'expired'],[{expiresAt:0},'expired'],[{decisionStatus:undefined},'decision'],
    [{decisionStatus:'rejected'},'rejected'],[{decisionId:'b'},'rejected'],[{decisionId:'unknown'},'decision']
  ];
  const s=state(denied.map(([patch],i)=>note(i,{text:'古い命令'+i,...patch})));
  let calls=0;
  const r=await kp.selectContext(read(s),R,()=>{calls++;return true;},{clock:()=>100});
  assert.equal(calls,0);
  assert.equal(r.reason,'none');
  assert.deepEqual(r.audit.map(a=>a.reason),denied.map(x=>x[1]));
  assert(!JSON.stringify(r).includes('古い命令'));
});

test('removed choice ids, rejected aliases, duplicates and denied copies cannot return',async()=>{
  const s=state([
    note('b'),note(2,{text:'特別な人'}),note(3,{text:'A  B'}),
    note(4,{text:'A\nB',decisionStatus:'rejected'}),note(5,{text:'パネル'}),note(6,{text:'パネル'}),
    note(7,{text:'候補7',decisionId:'a',decisionStatus:'adopted'})
  ]);
  const observed=[];
  const result=await kp.selectContext(read(s),R,p=>{observed.push(p.memo);return true;},all);
  assert.deepEqual(observed,['パネル','候補7']);
  assert.deepEqual(ids(result),[5,7]);
  assert.deepEqual(result.audit.map(a=>a.reason),['rejected','rejected','rejected','rejected','used','duplicate','used']);
});

test('all selectors distinguish a different numeric revision from an invalid scope',async()=>{
  const role='explore';
  const cases=[
    [{version:0},'revision'],[{version:1},'revision'],[{version:3},'revision'],
    [{version:'2'},'scope'],[{version:null},'scope'],[{version:undefined},'scope'],
    [{version:-1},'scope'],[{version:1.2},'scope'],[{version:Number.MAX_SAFE_INTEGER+1},'scope'],
    [{version:1,work:'other'},'scope'],[{version:1,scope:'library'},'scope'],
    [{version:2},'used']
  ];
  const s=state(cases.map(([patch],id)=>note(id,{recipients:[role],...patch})));
  const seen=[];
  const plain=kp.references(s,role);
  const packed=kp.packContext(s,role);
  const judged=await kp.selectContext(()=>s,role,x=>{seen.push(x.memo);return true;});
  for(const {audit} of [plain,packed,judged]){
    const reasons=new Map(audit.map(x=>[x.id,x.reason]));
    assert.deepEqual(cases.map((_,i)=>reasons.get(i)),cases.map(c=>c[1]));
  }
  assert.deepEqual(plain.hints,packed.packet.references);
  assert.deepEqual(judged.packet,packed.packet);
  assert.deepEqual(seen,[s.notes.at(-1).text]);

  // Preserve each API's first exclusion when more than one rule applies.
  const both=state([
    note('untrusted',{version:1,source:'model',recipients:[role]}),
    note('paused',{version:1,recipients:[role]})
  ],{blocked:['paused']});
  assert.deepEqual(kp.references(both,role).audit.map(a=>a.reason),['source','revision']);
  const denied=kp.packContext(both,role);
  assert.deepEqual(denied.audit.map(a=>a.reason),['revision','blocked']);
  const check=await kp.selectContext(()=>both,role,x=>{seen.push(x.memo);return true;});
  assert.deepEqual(check.audit,denied.audit);
  assert.deepEqual(seen,[s.notes.at(-1).text]);
});

test('invalid memo shapes are rejected consistently before calling a judge',async()=>{
  let calls=0;
  for (const entry of [null,undefined,0,'',false,[],Object.assign([],{id:'x'})]){
    const s=state([entry]);
    const error={name:'TypeError',message:'Each reference must be an object'};
    assert.throws(()=>kp.references(s,'predict'),error);
    assert.throws(()=>kp.packContext(s,R),error);
    await assert.rejects(kp.selectContext(()=>s,R,()=>{calls++;return true;}),error);
  }
  assert.equal(calls,0);
});

test('priority is scope then source then stable input order, no mutation',()=>{
  const common={work:null,version:null,scope:'library'};
  const s=state([note(1,common),note(2),note(3,{...common,source:'human'}),note(4,{source:'human'}),note(5)]);
  const original=structuredClone(s);
  const result=kp.packContext(s,R,{maxItems:4});
  assert.deepEqual(ids(result),[4,2,5,3]);
  assert.equal(result.audit[0].reason,'limit');
  result.packet.references[0].text='置換';
  result.packet.required[0].value='変更';
  assert.deepEqual(s,original);
});

test('exact UTF-8 accounting handles escapes, skips oversize and still fills a gap',()=>{
  const notes=[note(1,{text:'雪☃️"\\'}),note(2,{text:'😀'.repeat(100)}),note(3,{text:'z'})];
  const s=state(notes);
  const wanted=kp.packContext(state([notes[0],notes[2]]),R).packet.references;
  const budget=Buffer.byteLength(JSON.stringify(wanted));
  assert.deepEqual(ids(kp.packContext(s,R,{maxBytes:budget-1})),[1]);
  const exact=kp.packContext(s,R,{maxBytes:budget});
  assert.equal(exact.referenceBytes,budget);
  assert.deepEqual(ids(exact),[1,3]);
  assert.equal(exact.audit[1].reason,'budget');
  assert.equal(kp.packContext(s,R,{maxBytes:2}).referenceBytes,0);
});

test('duplicate ids, impossible metadata and incompatible decisions fail early',async()=>{
  for (const s of [state([note(1),note(1,{work:'other'})]),state([note(' ')]),state([null]),
    state([],{topics:[1]}),state([],{revision:-1}),state([],{input:' '}),state([],{adopted:['absent']}),
    state([],{required:[{id:1,key:'x',value:'a'},{id:2,key:'x',value:'b'}]})])
    assert.throws(()=>kp.packContext(s,R));
  for(const bad of [null,{maxBytes:-1},{maxItems:NaN},{maxItems:1.2},{maxBytes:1n},{unknown:true},
    {clock:()=>-1},{clock:0},{mode:'unique'}]) assert.throws(()=>kp.packContext(state(),R,bad));
  for(const bad of [{maxCandidates:-1},{timeoutMs:0},{timeoutMs:2147483648},{signal:{}},{mode:'first'}])
    await assert.rejects(kp.selectContext(read(state()),R,()=>true,bad));
});

test('the judge sees one memo and the input, never the work, roles, history or fixed items',async()=>{
  const s=state([note(1),note(2),note(3,{work:'other'}),note(4,{localPermission:false})]);
  const seen=[];
  const result=await kp.selectContext(read(s),R,async (body,{signal})=>{
    assert(signal instanceof AbortSignal);
    seen.push(body);
    return body.memo==='参考2';
  });
  assert.deepEqual(seen,[{request:s.input,memo:'参考1'},{request:s.input,memo:'参考2'}]);
  assert.deepEqual(ids(result),[2]);
  assert.equal(result.judged,2);
  assert.equal(result.reason,'selected');
  assert(!result.prompt.includes('参考1'));
});

test('unique abstains on ties, the default all mode enforces both limits',async()=>{
  const s=state([note(1),note(2),note(3)]);
  const unique=await kp.selectContext(read(s),R,()=>true,{mode:'unique'});
  assert.deepEqual(ids(unique),[]);
  assert.equal(unique.reason,'ambiguous');
  const many=await kp.selectContext(read(s),R,()=>true,{maxItems:2});
  assert.deepEqual(ids(many),[1,2]);
  const short=await kp.selectContext(read(s),R,()=>true,{mode:'all',maxBytes:many.referenceBytes-1});
  assert.deepEqual(ids(short),[1]);
  assert.equal(short.audit[1].reason,'budget');
  const none=await kp.selectContext(read(s),R,()=>false,all);
  assert.equal(none.reason,'none');
  assert(none.audit.every(a=>a.reason==='irrelevant'));
});

test('a partial vote or invalid reply never becomes authority',async()=>{
  const s=state([note(1),note(2)]);
  for (const f of [()=>null,()=>({useful:true}),()=>1,()=>Promise.reject(Error('user note'))]) {
    const result=await kp.selectContext(read(s),R,p=>p.memo==='参考1'?true:f(),all);
    assert.deepEqual(ids(result),[]);
    assert(['invalid','unavailable'].includes(result.reason));
    assert(!JSON.stringify(result).includes('user note'));
    assert.deepEqual(result.packet.required,s.required);
  }
});

test('bounded work: reject too many candidates and do not inspect out-of-budget text',async()=>{
  let calls=0;
  const judge=()=>{calls++;return true;};
  const s=state([note(1),note(2)]);
  for(const opts of [{maxCandidates:1},{maxBytes:1},{maxItems:0}]) {
    const r=await kp.selectContext(read(s),R,judge,opts);
    assert.equal(r.judged,0);
    assert.deepEqual(ids(r),[]);
  }
  assert.equal(calls,0);
});

test('fail closed on a state change even before a second memo leaves the host',async()=>{
  for (const update of [
    s=>s.version++, s=>s.input='別の依頼', s=>s.goal='変更',
    s=>s.work='q', s=>s.topics=[], s=>s.notes.reverse(), s=>s.notes[1].recipients=[],
    s=>s.notes[1].localPermission=false, s=>s.notes[1].decisionStatus='rejected',
    s=>s.notes[0].text='置換', s=>s.required[0].value='新しい確定事項',s=>s.rejected.push('a')
  ]) {
    const s=state([note(1),note(2)]);
    const r=await kp.selectContext(read(s),R,async ()=>{update(s);return true;},all);
    assert.equal(r.reason,'stale');
    assert.equal(r.judged,1);
    assert.deepEqual(ids(r),[]);
    assert.deepEqual(r.packet.required,s.required);
  }
});

test('the overall deadline includes initial and final synchronous state reads',async t=>{
  let now=0;
  t.mock.method(performance,'now',()=>now);
  for (const slowRead of [1,2,3]) {
    now=0;
    const s=state([note(1)]);
    let reads=0,calls=0,signal;
    const result=await kp.selectContext(()=>{
      if (++reads===slowRead) now=1000;
      return s;
    },R,(_,ctx)=>{calls++;signal=ctx.signal;return true;},{timeoutMs:1000});
    assert.equal(result.reason,'timeout','read '+slowRead);
    assert.equal(result.judged,slowRead===3?1:0);
    assert.equal(calls,result.judged);
    if (signal) assert(signal.aborted);
    assert.deepEqual(ids(result),[]);
    assert.deepEqual(result.packet.required,s.required);
  }
});

test('an unresponsive judge gets only the remaining time after the first read',async t=>{
  const s=state([note(1)]);
  let now=0,delay,signal;
  t.mock.method(performance,'now',()=>now);
  t.mock.method(globalThis,'setTimeout',(cancel,ms)=>{
    delay=ms;
    queueMicrotask(()=>{now+=ms;cancel();});
  });
  const r=await kp.selectContext(()=>{now=Math.max(now,900);return s;},R,(_,ctx)=>{
    signal=ctx.signal;
    return new Promise(()=>{});
  },{timeoutMs:1000});
  assert.equal(delay,100);
  assert.equal(r.judged,1);
  assert.equal(r.reason,'timeout');
  assert(signal.aborted);
  assert.deepEqual(ids(r),[]);
  assert.deepEqual(r.packet.selected.map(x=>x.id),['a']);
});

test('expiry crossing and cancellation discard every answer',async()=>{
  let t=1;
  const s=state([note(1,{expiresAt:3}),note(2)]);
  const expired=await kp.selectContext(read(s),R,()=>{t=3;return true;},{clock:()=>t});
  assert.equal(expired.reason,'stale');
  const c=new AbortController();
  const running=kp.selectContext(read(s),R,()=>new Promise(()=>{}),{clock:()=>1,signal:c.signal});
  c.abort();
  assert.equal((await running).reason,'aborted');
  assert.equal((await kp.selectContext(read(s),R,()=>true,{signal:c.signal})).judged,0);
  let sent;
  const timeout=await kp.selectContext(read(s),R,(_, {signal})=>{sent=signal;return new Promise(()=>{});},{timeoutMs:25});
  assert.equal(timeout.reason,'timeout');
  assert(sent.aborted);
});

test('memory rejects non-object and array notes before storing or replacing a record',()=>{
  const memory=kp.createMemory({notes:[note(1),note(2)],blocked:[1],revision:7});
  const before=memory.snapshot();
  const invalid=[Object.assign([],note(1)),Object.assign([],note(3)),[],null,undefined,0,'x',false];
  for(const entry of invalid){
    const error={name:'TypeError',message:'Each reference must be an object'};
    assert.throws(()=>kp.createMemory({notes:[note(4),entry]}),error);
    assert.throws(()=>memory.put(entry),error);
    assert.deepEqual(memory.snapshot(),before);
  }
  const restored=kp.createMemory(JSON.parse(JSON.stringify(memory.snapshot())));
  const after=kp.packContext({...state(),...restored.snapshot()},R);
  assert.deepEqual(after.audit,[{id:1,reason:'blocked'},{id:2,reason:'used'}]);
  assert.equal(restored.put(note(3)),8);
});

test('snapshots are isolated, reversible pauses differ from forgetting, ABA changes invalidate responses',async()=>{
  const memory=kp.createMemory({notes:[note(1)]});
  const current=()=>({...state(),...memory.snapshot()});
  const r=await kp.selectContext(current,R,()=>{
    assert(memory.pause(1));assert(memory.resume(1));return true;
  });
  assert.equal(r.reason,'stale');
  assert.equal(memory.revision,2);
  assert(memory.pause(1));
  const original=note(1,{text:'更新'});
  memory.put(original);original.text='外部変更';
  const snap=memory.snapshot();
  assert.equal(snap.notes[0].text,'更新');
  assert.equal(kp.packContext(current(),R).audit[0].reason,'blocked');
  const other=kp.createMemory(JSON.parse(JSON.stringify(snap)));
  assert.equal(other.resume(1),true);
  assert.equal(other.resume(1),false);
  snap.notes[0].text='変えた';
  assert.equal(other.snapshot().notes[0].text,'更新');
  assert.equal(other.forget(1),true);
  assert.equal(other.forget(1),false);
  assert.equal(other.size,0);
  assert.equal(memory.size,1);
  assert.throws(()=>kp.createMemory({notes:[note(1),note(1)]}));
  assert.throws(()=>kp.createMemory({blocked:['x']}));
  assert.throws(()=>kp.createMemory({revision:Number.MAX_SAFE_INTEGER}).put(note(2)));
});
