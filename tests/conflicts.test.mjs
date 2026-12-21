import test from 'node:test';
import assert from 'node:assert/strict';
import kp from '../src/index.js';

const policy={conflictPolicy:'omit'};
const mk=(id,text,extra={})=>({id,source:'human',scope:'library',topic:'help',recipients:['answer'],
  decisionStatus:'uncommitted',referenceStatus:'verified',localPermission:true,
  expired:false,factKey:'time',text,...extra});
const brief=notes=>({work:'demo',input:'開店は何時？',topics:['help'],notes});
const ids=r=>(JSON.parse(r.prompt).references??[]).map(x=>x.id);

test('conflicts are opt-in, checked before ranking, judging and byte truncation',async()=>{
  const s=brief([mk('a','開店は9時'),mk('b','開店は10時。'+'長い'.repeat(100)),
    mk('c','開店は9時 ',{factKey:undefined}),mk('d','開店は東口から',{factKey:'door'})]);
  assert.deepEqual(ids(kp.packContext(s,'answer')),['a','d']);
  const seen=[];
  const r=await kp.selectPlan(()=>s,'answer',({memo})=>{seen.push(memo);return true;},
    {...policy,searchLimit:1,budget:{unit:'bytes',limit:512}});
  assert.deepEqual(seen,['開店は東口から']);
  assert.deepEqual(ids(r),['d']);
  assert.deepEqual(r.audit.map(x=>x.reason),['conflict','conflict','conflict','used']);
  assert(!r.prompt.includes('factKey'));
});

test('unavailable notes cannot veto a valid reference',()=>{
  for(const extra of [{scope:'work',work:'demo',version:2},{recipients:['other']},{expired:true},
    {source:'model'},{topic:'x'},{localPermission:false},{decisionStatus:'rejected'}]){
    const s=brief([mk(1,'九時'),mk(2,'十時',extra)]);
    assert.deepEqual(ids(kp.packContext(s,'answer',policy)),[1]);
  }
  const s=brief([mk(1,'九時'),mk(2,'十時')]);
  assert.deepEqual(ids(kp.packContext({...s,blocked:[2]},'answer',policy)),[1]);
  assert.deepEqual(ids(kp.packContext(s,'answer',policy)),[]);
});

test('type-sensitive fixed keys win and identical notes still deduplicate',()=>{
  const s={...brief([mk(1,'九時'),mk(2,'水曜',{factKey:0}),mk(3,'東口',{factKey:'0'}),
    mk(4,'東口  ',{factKey:'0'})]),required:[{id:'r',key:'time',value:'七時'}],
    choices:[{id:'a',key:0,value:'木曜'}],adopted:['a']};
  const r=kp.packContext(s,'answer',policy);
  assert.deepEqual(ids(r),[3]);
  assert.deepEqual(r.audit.map(x=>x.reason),['conflict','conflict','used','duplicate']);
  assert.equal(r.packet.required[0].value,'七時');
  assert.equal(r.packet.selected[0].value,'木曜');
  assert.throws(()=>kp.packContext(s,'answer',{conflictPolicy:'guess'}),RangeError);
  assert.throws(()=>kp.packContext(brief([mk(1,'x',{factKey:''})]),'answer',policy),TypeError);
});
