import test from 'node:test';
import assert from 'node:assert/strict';
import {packContext,selectContext,createMemory} from '../src/index.js';

const note=(id,text,patch={})=>({
  id, text, source:'human', scope:'library', topic:'inbox', recipients:['write'],
  referenceStatus:'verified', localPermission:true, decisionStatus:'uncommitted',
  expired:false,...patch
});
const brief=(input,notes,patch={})=>({
  work:'example',version:3,input,topics:['inbox'],notes,
  required:[{id:'language',key:'language',value:'日本語で一文'}],...patch
});
const ids=r=>(r.packet.references??[]).map(n=>n.id);

test('a short query retrieves within a shared collection, with original spelling',()=>{
  const s=brief('Ｃａｆｅ営業開始',[
    note(1,'営業時間は店舗ごとに違う'),note(2,'CafE営業開始は朝7時。'),note(3,'列車は8時発')]);
  const original=structuredClone(s);
  const result=packContext(s,'write',{searchLimit:1});
  assert.deepEqual(ids(result),[2]);
  assert.equal(result.packet.references[0].text,'CafE営業開始は朝7時。');
  assert.deepEqual(result.audit.map(x=>x.reason),['rank','used','unmatched']);
  assert.deepEqual(s,original);
  assert.deepEqual(ids(packContext(s,'write')),[1,2,3]);
  assert.deepEqual(ids(packContext({...s,topics:[]},'write',{searchLimit:4})),[]);
  assert.throws(()=>packContext(s,'write',{searchLimit:0}),RangeError);
  assert.throws(()=>packContext(s,'write',{searchLimit:2.5}),RangeError);
});

test('out-of-scope and unapproved items cannot affect relevance or reach the judge',async()=>{
  const s=brief('同じ名前の資料',[
    note(1,'同じ名前の資料です',{topic:'elsewhere'}),
    note(2,'同じ名前の資料',{localPermission:false}),
    note(3,'同じ名前の資料です！',{decisionStatus:'rejected'}),
    note(4,'同じ名前の資料です。',{scope:'work',work:'example',version:2}),
    note(5,'同じ名前',{recipients:['check']}),
    note(6,'資料は2冊。'),
    note(7,'資料室の見取り図。',{expired:true})
  ]);
  const seen=[];
  const result=await selectContext(()=>s,'write',x=>{seen.push(x);return true;},{searchLimit:1});
  assert.deepEqual(seen,[{request:s.input,memo:'資料は2冊。'}]);
  assert.deepEqual(ids(result),[6]);
  assert.deepEqual(result.audit.map(x=>x.reason),['topic','permission','rejected','revision','recipient','used','expired']);
});

test('ranking never changes the precedence of valid work, source, or stable ties',()=>{
  const s=brief('桜の開花',[
    note(1,'桜の開花の予報'),note(2,'桜の開花',{scope:'work',work:'example',version:3,source:'verified'}),
    note(3,'開花は明日',{scope:'work',work:'example',version:3}),
    note(4,'開花は今日',{scope:'work',work:'example',version:3})
  ]);
  assert.deepEqual(ids(packContext(s,'write',{searchLimit:3})),[3,4,2]);
});

test('no match, single characters, Unicode combining marks and late mutations',async()=>{
  const s=brief('雨',[note(1,'朝から雨。'),note(2,'パイナップルの産地')]);
  assert.deepEqual(ids(packContext(s,'write',{searchLimit:1})),[1]);
  for(const input of ['。。。','学校行事']) {
    const r=packContext({...s,input},'write',{searchLimit:1});
    assert.deepEqual(ids(r),[]);
    assert.deepEqual(r.packet.required,s.required);
    assert.equal(r.reason,'none');
  }
  s.input='パイナップル';
  const mem=createMemory(s);
  const state=()=>({...s,...mem.snapshot()});
  const r=await selectContext(state,'write',()=>{mem.pause(2);return true;},{searchLimit:1});
  assert.equal(r.reason,'stale');
  assert.deepEqual(ids(r),[]);
});

test('retrieval and the final array have independent limits',async()=>{
  const s=brief('駅前の案内',[note(1,'駅前の案内は朝'),note(2,'駅前の案内は昼'),note(3,'駅前の案内は夜')]);
  const one=packContext(s,'write',{searchLimit:1});
  const z=await selectContext(()=>s,'write',()=>true,{searchLimit:2,maxBytes:one.referenceBytes});
  assert.equal(z.judged,2);
  assert.deepEqual(ids(z),[1]);
  assert.deepEqual(z.audit.map(x=>x.reason),['used','budget','rank']);
  assert(!JSON.stringify(z.packet).includes('駅前の案内は昼'));
  const fail=await selectContext(()=>s,'write',()=>true,{searchLimit:2,maxCandidates:1});
  assert.equal(fail.reason,'tooManyCandidates');
  assert.equal(fail.judged,0);
});
