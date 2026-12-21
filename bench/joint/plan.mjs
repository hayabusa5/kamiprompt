import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {samples as initial,state as first,sha} from '../context100/plan.mjs';
import {samples as pairs,state as paired} from '../context60/fixture.mjs';
import {samples as verification,state as last} from '../validation100/plan.mjs';
import api from '../baseline/context.js';
const url=f=>new URL(f,import.meta.url);
export const read=f=>readFileSync(url(f),'utf8');
export const rows=f=>read(f).trimEnd().split('\n').map(JSON.parse);
export const suites=[['context100',initial,first],['context60',pairs,paired],['validation100',verification,last]];
export async function plan(freeze=false) {
  const jobs=[];
  for(const [suite,set,make] of suites) for(const q of set){
    const state=make(q), allowed=[];
    const result=await api.selectContext(()=>state,'explore',({request,memo})=>{
      assert.equal(request,q.request);
      const valid=state.notes.filter(n=>n.text===memo);
      assert.equal(valid.length,1);
      allowed.push(valid[0]);
      return false;
    });
    assert.equal(result.reason,'none');
    assert.equal(allowed.length,result.judged);
    assert(allowed.length>0);
    jobs.push({suite,id:q.id,state,allowed});
  }
  assert.equal(jobs.length,260);
  const attempts=[false,true].flatMap(reverse=>jobs.map(j=>{
    const present=reverse?[...j.allowed].reverse():j.allowed;
    const line=JSON.stringify({request:j.state.input,memos:present.map(x=>x.text)});
    return {...j,reverse,present,line};
  }));
  const stream=attempts.map(x=>x.line+'\n').join('');
  const files=['Choose.swift','plan.mjs','protocol.md',...suites.flatMap(([s])=>['input','gold'].map(k=>'../'+s+'/'+k+'.jsonl'))];
  const stamp={stream:sha(stream),files:Object.fromEntries(files.map(f=>[f,sha(read(f==='plan.mjs'?'original/plan.mjs.txt':f))]))};
  if(freeze) writeFileSync(url('lock.json'),JSON.stringify(stamp,null,2)+'\n',{flag:'wx'});
  assert.deepEqual(JSON.parse(read('lock.json')),stamp);
  return {stream,attempts};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  process.stdout.write((await plan(process.argv.includes('--freeze'))).stream);
