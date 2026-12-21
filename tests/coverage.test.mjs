import test from 'node:test';
import assert from 'node:assert/strict';
import kp from '../src/index.js';

const note=(id,text,opts={})=>({id,text,recipients:['answer'],source:'human',
  scope:'library',topic:'faq',referenceStatus:'verified',decisionStatus:'uncommitted',
  localPermission:true,expired:false,...opts});
const query=(input,...notes)=>({work:'guide',input,topics:['faq'],notes});
const opts={searchLimit:4,searchMode:'coverage'};
const ids=result=>(result.packet.references??[]).map(x=>x.id);
const pick=s=>kp.packContext(s,'answer',opts);
test('coverage retrieves complementary notes, preserving original spelling',()=>{
  const s=query('講演会の会場と駐車場は？',note(1,'講演会の会場はホールＡです。'),
    note(2,'講演会の広告を掲載します。'),note(3,'駐車場は裏手です。'));
  const r=pick(s);
  assert.deepEqual(ids(r),[1,3]);
  assert.deepEqual(r.audit.map(x=>x.reason),['used','weak','used']);
  assert(r.prompt.includes('ホールＡ'));
  const limited=kp.packContext(s,'answer',{...opts,searchLimit:1});
  assert.deepEqual(ids(limited),[1]);
  assert.equal(limited.audit[2].reason,'rank');
});
test('coverage matches full words, script boundaries, numbers and normalized spelling',()=>{
  const s=query('ＣＡＦＥのロッカー Café ９',note(1,'cafeは入口の左。'),
    note(2,'CAFETERIA'),note(3,'カフェ cafe\u0301 9'),note(4,'ロッカーの横です。'));
  assert.deepEqual(ids(pick(s)),[4,3,1]);
  assert.deepEqual(ids(pick(query('傘を置く先',note(1,'傘は右側に。')))),[1]);
  assert.deepEqual(ids(pick(query('!!!',note(1,'!!!')))),[]);
  assert.deepEqual(ids(pick(query('おしらせ',note(1,'おしらせです。')))),[1]);
  assert.deepEqual(ids(pick(query('Tickets and coats',note(1,'COATS'),note(2,'tickets')))),[1,2]);
});
test('weak overlap may abstain and does not replace BM25 or the host priority',()=>{
  const s=query('雨',note(1,'雨の駅'),note(2,'雨の例文'));
  assert.deepEqual(ids(pick(s)),[]);
  assert.deepEqual(ids(kp.packContext(s,'answer',{searchLimit:4})),[1,2]);
  assert.deepEqual(kp.packContext(s,'answer',{searchLimit:4,searchMode:'bm25'}),
    kp.packContext(s,'answer',{searchLimit:4}));
  assert.deepEqual(ids(pick(query('parking bus departure',note(1,'Bus departure'),
    note(2,'Parking',{scope:'work',work:'guide',version:1})))),[2,1]);
  assert.throws(()=>kp.packContext(s,'answer',{searchMode:'coverage'}),RangeError);
  assert.throws(()=>kp.packContext(s,'answer',{searchLimit:4,searchMode:'other'}),RangeError);
});
test('permissions are checked before calculating document frequencies or calling a judge',async()=>{
  const s=query('cafe',note(1,'cafe public'),note(2,'cafe private',{localPermission:false}),
    note(3,'cafe old',{expired:true}),note(4,'cafe secret',{recipients:['other']}));
  const seen=[];
  const r=await kp.selectPlan(()=>s,'answer',({memo})=>{seen.push(memo);return true;},
    {...opts,budget:{unit:'bytes',limit:512}});
  assert.deepEqual(seen,['cafe public']);
  assert.deepEqual(r.audit.map(x=>x.reason),['used','permission','expired','recipient']);
  assert.equal(r.prompt,pick(s).prompt);
});
