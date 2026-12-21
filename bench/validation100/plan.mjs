import '../replay-sources.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {sha,input} from '../context100/plan.mjs';
import {checkedUsage} from '../context100/records.mjs';
import old from '../baseline/kamiprompt.js';
import api from '../baseline/context.js';

const url=f=>new URL(f,import.meta.url);
export const get=f=>readFileSync(url(f),'utf8');
export const records=f=>get(f).trimEnd().split('\n').map(JSON.parse);
export const arms=['current','standard','rank4','apple','rank4Apple'];
export const role='explore',required=[{id:'style',key:'言語',value:'日本語で答える'}];
export const samples=records('input.jsonl').flatMap(({scene,notes,questions})=>
  questions.map(q=>({...q,scene,notes}))).sort((a,b)=>sha(a.request)<sha(b.request)?-1:1);
assert.equal(samples.length,100);
assert.equal(new Set(samples.map(q=>q.id)).size,100);
assert.equal(new Set(samples.map(q=>q.request)).size,100);
assert.equal(new Set(samples.map(q=>q.scene)).size,25);
export function state(row){
  const notes=row.notes.map(({text,gate},i)=>{
    assert(['valid','old','other','role','rejected'].includes(gate));
    return {id:i+1,text,topic:'資料',work:gate==='other'?'elsewhere':row.scene,version:gate==='old'?1:2,
      recipients:[gate==='role'?'predict':role],scope:'work',source:'human',referenceStatus:'verified',
      decisionStatus:gate==='rejected'?'rejected':'uncommitted',expired:false,localPermission:true};
  });
  return {work:row.scene,version:2,input:row.request,goal:row.request,required,choices:[],
    rejected:[],adopted:[],topics:['資料'],notes};
}
export const jobs=[];
for(const row of samples){
  assert.equal(row.notes.length,8);
  const {notes}=state(row);
  const allowed=notes.filter(n=>row.notes[n.id-1].gate==='valid');
  assert.equal(allowed.length,6);
  assert.equal(row.notes.filter(n=>n.gate==='rejected').length,1);
  for(const n of allowed) jobs.push({qid:row.id,id:n.id,line:input(row.request,n.text)});
}
assert.equal(jobs.length,600);
assert.equal(new Set(jobs.map(x=>x.line)).size,jobs.length);
const stream=jobs.map(x=>x.line+'\n').join('');
function lock(name,value,freeze) {
  if(freeze)writeFileSync(url(name),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
  assert.deepEqual(value,JSON.parse(get(name)));
}
export function check(freeze=false) {
  // Both recorded versions come from the original experiment.
  for(const [path,hash] of Object.entries(JSON.parse(get('protocol-lock.json')))){
    const source=path.startsWith('src/')?'../baseline/'+path.slice(4):'../../'+path;
    assert.equal(sha(get(source)),hash,path);
  }
  const files=['plan.mjs','protocol-lock.json','input.jsonl','gold.jsonl','blind-check.json'];
  lock('lock.json',{files:Object.fromEntries(files.map(f=>[f,sha(get(f==='plan.mjs'?'original/plan.mjs.txt':f))])),stream:sha(stream)},freeze);
  return stream;
}
export const ids=packet=>(packet.references??[]).map(x=>x.id);
export async function generate(freeze=false){
  check();
  const observed=records('observed.jsonl');
  assert.equal(observed.length,jobs.length);
  const lookup=new Map();
  for(const [i,job] of jobs.entries()){
    const v=observed[i];
    checkedUsage(v,job.line,i+1);
    if(!v.failure)assert.equal(typeof v.useful,'boolean');
    lookup.set(job.line,{...v,id:job.id,qid:job.qid});
  }
  const outputs=[];
  for(const [i,row] of samples.entries()){
    const s=state(row);
    const results={current:{packet:old.project(s,role,384)},standard:api.packContext(s,role),
        rank4:api.packContext(s,role,{searchLimit:4})};
    for(const method of ['apple','rank4Apple']){
      const votes=[];
      const judge=({request,memo})=>{
        const v=lookup.get(input(request,memo));
        if(!v) throw Error('Missing');
        votes.push(v);
        if(v.failure) throw Error('Failed');
        return v.useful;
      };
      const r=await api.selectContext(()=>s,role,judge,method==='apple'?{}:{searchLimit:4});
      assert.equal(votes.length,r.judged);
      assert(votes.every(v=>v.qid===row.id));
      assert.equal(r.reason==='unavailable',votes.some(v=>v.failure));
      assert(['none','selected','unavailable'].includes(r.reason));
      if(!votes.some(v=>v.failure)&&method==='apple') assert.equal(votes.length,6);
      if(method==='rank4Apple')assert(votes.length<=4);
      results[method]={...r,votes};
    }
    for(let j=0;j<arms.length;j++){
      const method=arms[(i+j)%arms.length],{packet,votes=[]}=results[method];
      assert.deepEqual(packet.required,required);
      assert.equal(packet.input,row.request);
      assert(old.bytes(packet.references??[])<=384);
      for (const n of packet.references??[]) {
        const memo=row.notes[n.id-1];
        assert.equal(n.text,memo.text);
        assert(memo.gate==='valid'||(method==='current'&&memo.gate==='rejected'));
      }
      outputs.push({idx:i,id:row.id,scene:row.scene,method,body:JSON.stringify(packet),votes});
    }
  }
  assert.equal(outputs.length,500);
  const stream=outputs.map(o=>o.body+'\n').join('');
  lock('answer-lock.json',{observed:sha(get('observed.jsonl')),stream:sha(stream)},freeze);
  return {outputs,stream};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const make=process.argv.includes('--freeze');
  process.stdout.write(process.argv.includes('--answers')?(await generate(make)).stream:check(make));
}
