import assert from 'node:assert/strict';
import {writeFileSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {samples,sha,role,state,input,read,fingerprint} from '../context100/plan.mjs';
import api from '../baseline/context.js';

export const get=f=>readFileSync(new URL(f,import.meta.url),'utf8');
export const limits=[1,4,8];
const tag='共通資料', work='shared-set';
export const pool=samples.flatMap(row=>state(row).notes.map(n=>({
  ...n, topic:tag, work:n.work===row.id?work:'unrelated',
}))).sort((a,b)=>sha(a.text)<sha(b.text)?-1:1).map((n,i)=>({...n,id:i+1}));
export function query(r){
  return {work,input:r.request,topics:[tag],version:2,notes:pool};
}
export const eligible=n=>n.work===work&&n.version===2&&n.recipients.includes(role)&&n.decisionStatus!=='rejected';
const allowed=new Set(pool.filter(eligible).map(n=>n.text));
assert.equal(pool.length,200);
assert.equal(allowed.size,180);
export async function build(){
  const jobs=[],groups=[];
  for(const row of samples) {
    const s=query(row), rank=[];
    const out=await api.selectContext(()=>s,role,({request,memo})=>{
      assert.equal(request,row.request);
      assert(allowed.has(memo));
      const note=pool.find(n=>n.text===memo);
      const job={qid:row.id,id:note.id,body:input(request,memo),index:jobs.length};
      rank.push(job);
      jobs.push(job);
      return false;
    },{searchLimit:8,mode:'all'});
    assert.equal(out.reason,'none');
    assert.equal(out.judged,rank.length);
    assert(rank.length<=8);
    groups.push(rank);
  }
  assert.equal(new Set(jobs.map(x=>x.body)).size,jobs.length);
  return {jobs,groups,stream:jobs.map(j=>j.body+'\n').join('')};
}
export async function locked(freeze=false) {
  assert.deepEqual(fingerprint(),JSON.parse(read('lock.json')));
  const plan=await build();
  const files=['plan.mjs','protocol.md','../../src/search.js','../../apple/VerifyMemo.swift',
               '../context100/input.jsonl','../context100/gold.jsonl'];
  const original={'plan.mjs':'original/plan.mjs.txt','../../src/search.js':'../baseline/search.js'};
  const lock={files:Object.fromEntries(files.map(f=>[f,sha(get(original[f]??f))])),jobs:plan.jobs.length,stream:sha(plan.stream)};
  if(freeze) writeFileSync(new URL('lock.json',import.meta.url),JSON.stringify(lock,null,2)+'\n',{flag:'wx'});
  assert.deepEqual(lock,JSON.parse(get('lock.json')));
  return plan;
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  process.stdout.write((await locked(process.argv[2]==='--freeze')).stream);
