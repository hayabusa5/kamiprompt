import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {samples,rows,state,sha,fingerprint,read} from '../context60/fixture.mjs';
import {checkedUsage} from '../context100/records.mjs';
import kp from '../baseline/kamiprompt.js';
import api from '../baseline/context.js';
const url=f=>new URL(f,import.meta.url);
export const get=f=>readFileSync(url(f),'utf8');
export const records=f=>get(f).trimEnd().split('\n').map(JSON.parse);
export const arms=['current','compact','appleAll','compactAppleAll'];
export const observations=rows('observed.jsonl');
assert.deepEqual(fingerprint(),JSON.parse(read('lock.json')));
assert.equal(observations.length,180);
export async function makePlan() {
  const output=[];
  for(const [i,row] of samples.entries()) {
    const s=state(row);
    const packet=kp.project(s,'explore',384);
    const brief=api.packContext(s,'explore',{maxItems:3});
    assert.deepEqual(brief.packet,packet);
    let offset=3*i;
    const replay=({request,memo})=>{
      const entry=observations[offset++];
      checkedUsage(entry,JSON.stringify({request,memos:[memo]}),offset);
      assert.equal(typeof entry.useful,'boolean');
      return entry.useful;
    };
    const judged=await api.selectContext(()=>s,'explore',replay,{mode:'all',maxItems:3});
    assert.equal(judged.judged,3);
    assert.equal(offset,3*i+3);
    assert(['none','selected'].includes(judged.reason));
    const bodies={current:JSON.stringify(packet),compact:brief.prompt,
      appleAll:JSON.stringify(judged.packet),compactAppleAll:judged.prompt};
    for(let pos=0;pos<4;pos++) {
      const method=arms[(i+pos)%4];
      output.push({idx:i,id:row.id,method,body:bodies[method]});
    }
  }
  assert.equal(output.length,240);
  return output;
}
export async function locked(freeze=false) {
  const plan=await makePlan();
  const stream=plan.map(r=>r.body+'\n').join('');
  const files=['Respond.swift','protocol.md','plan.mjs','../context60/lock.json','../context60/observed.jsonl'];
  const lock={files:Object.fromEntries(files.map(f=>[f,sha(get(f==='plan.mjs'?'original/plan.mjs.txt':f))])),stream:sha(stream)};
  if(freeze) writeFileSync(url('lock.json'),JSON.stringify(lock,null,2)+'\n',{flag:'wx'});
  assert.deepEqual(lock,JSON.parse(get('lock.json')));
  return {plan,stream};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  process.stdout.write((await locked(process.argv[2]==='--freeze')).stream);
