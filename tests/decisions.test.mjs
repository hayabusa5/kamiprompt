import test from 'node:test';
import assert from 'node:assert/strict';
import kp from '../src/index.js';

const role='write';
const memo=(id,patch={})=>({id,text:'休館日は パネルで確認',topic:'案内',
  source:'human',scope:'work',work:'中央',version:1,recipients:[role],
  localPermission:true,expired:false,referenceStatus:'verified',decisionStatus:'uncommitted',...patch});
const brief=(notes,more={})=>({work:'中央',input:'休館日はいつ',goal:'案内',topics:['案内'],notes,...more});
const opt={clock:()=>1000};
const rejected={text:'  休館日は\nパネルで確認 ',decisionStatus:'rejected'};
const ids=r=>(r.packet.references??[]).map(x=>x.id);

test('declining a note survives pause, expiry and revoked display permission in either order',async()=>{
  for(const condition of [
    {}, {expired:true}, {expiresAt:1000}, {expiresAt:999}, {localPermission:false},
    {referenceStatus:null},{expired:true,localPermission:false,referenceStatus:null}
  ]) for(const alias of [{decisionStatus:'rejected'}, {decisionStatus:'uncommitted',decisionId:0},
      {decisionStatus:'adopted',decisionId:0}]) for(const reverse of [false,true]){
    const ns=[memo(1,{...rejected,...alias,...condition}),memo(2)];
    const state=brief(reverse?ns.reverse():ns,{choices:[{id:0,key:'曜日',value:'原案'}],rejected:[0]});
    for(const blocked of [[],[1]]) {
      const s={...state,blocked};
      const packed=kp.packContext(s,role,opt);
      const seen=[];
      const result=await kp.selectContext(()=>s,role,x=>{seen.push(x);return true;},{...opt,searchLimit:1});
      for(const v of [result,packed]){
        assert.deepEqual(ids(v),[]);
        assert.equal(v.audit.find(x=>x.id===2).reason,'rejected');
        assert(!v.prompt.includes('パネル'));
      }
      assert.deepEqual(seen,[]);
    }
  }
});
test('denied id and rejected decision text stay excluded even while a source is paused',()=>{
  const s=brief([memo(0),memo(1),memo(2,{text:'旧案'})],{blocked:[0],
    choices:[{id:0,key:'案',value:'旧案'}],rejected:[0]});
  assert.deepEqual(kp.packContext(s,role).audit.map(a=>a.reason),['blocked','rejected','rejected']);
});
test('pause and resume keep a denial, deleting the only decision removes it',()=>{
  const mem=kp.createMemory({notes:[memo(1,rejected),memo(2)]});
  const check=()=>ids(kp.packContext({...brief([]),...mem.snapshot()},role));
  assert.deepEqual(check(),[]);
  mem.pause(1);assert.deepEqual(check(),[]);
  mem.resume(1);assert.deepEqual(check(),[]);
  mem.forget(1);assert.deepEqual(check(),[2]);
});
test('a denial outside the permitted scope cannot suppress a local reference',()=>{
  for(const outside of [{work:'別館'},{version:0},{topic:'音楽'},{recipients:['read']},
    {recipients:[role,null]},{source:'generated'},{scope:'library',work:'別館'}]){
    const s=brief([memo(1,{...rejected,...outside}),memo(2)]);
    assert.deepEqual(ids(kp.packContext(s,role)),[2]);
  }
});
test('an adopted note must point to the effective decision, including after a clear or key collision',async()=>{
  const jp={id:'jp',key:'形式',value:'日本語で一文'};
  const en={id:0,key:'形式',value:'英語で三文'};
  // A work-local note would also expire on decide()'s version increment.
  const note=memo(1,{scope:'library',work:null,version:null,text:'英語で三文で書く',
    decisionId:0,decisionStatus:'adopted'});
  const original=kp.start(brief([note],{choices:[en],adopted:[0]}));
  assert.deepEqual(ids(kp.packContext(original,role)),[1]);
  for(const change of [
    {required:[jp]}, {choices:[jp,en],adopted:[0,'jp']}, {adopted:[]},
    {notes:[{...note,decisionId:null}]}, {notes:[{...note,decisionId:undefined}]},
    {notes:[{...note,decisionId:'0'}]}, kp.decide(original,'clear',0)
  ]){
    const s={...original,...change};
    const result=await kp.selectContext(()=>s,role,()=>true);
    assert.equal(result.judged,0);
    assert.deepEqual(result.packet,kp.packContext(s,role).packet);
    assert.deepEqual(ids(result),[]);
    assert.deepEqual(result.packet.required,s.required);
    assert.equal(result.audit[0].reason,'decision');
    if(s.choices.length>1)assert.deepEqual(result.packet.selected,[jp]);
  }
  assert.equal(kp.packContext(kp.decide(original,'reject',0),role).audit[0].reason,'rejected');
});
test('a host object with data fields compares equally on every read and still detects changes',async()=>{
  class Brief {}
  for(const make of [()=>new Brief(),()=>Object.create(null),()=>({})]){
    const value=Object.assign(make(),brief([Object.assign(make(),memo(1)),memo(2,{text:'曜日は水曜'})]));
    const r=await kp.selectContext(()=>value,role,()=>true);
    assert.equal(r.reason,'selected');
    assert.deepEqual(ids(r),[1,2]);
    const stale=await kp.selectContext(()=>value,role,()=>{value.notes[1].localPermission=false;return true;});
    assert.equal(stale.reason,'stale');
    assert.equal(stale.judged,1);
    assert.deepEqual(ids(stale),[]);
  }
  await assert.rejects(kp.selectContext(()=>({...brief([memo(1)]),method:()=>true}),role,()=>true),
    e=>e instanceof TypeError && !e.message.includes('method'));
});
