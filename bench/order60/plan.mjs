import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {locked as inputs} from '../answers60/plan.mjs';
import {sha} from '../context60/fixture.mjs';
export const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');
export const records=f=>read(f).trimEnd().split('\n').map(JSON.parse);
export const arms=['last','repeat','lastApple','repeatApple'];
export async function locked(freeze=false) {
  const {plan:past}=await inputs();
  const plan=[];
  for(let idx=0;idx<60;idx++) {
    const row=past.filter(r=>r.idx===idx);
    for(let p=0;p<4;p++){
      const method=arms[(p+idx)%4];
      const r=row.find(x=>x.method===(method.endsWith('Apple')?'compactAppleAll':'compact'));
      const {input,...rest}=JSON.parse(r.body);
      const out={...rest,input};
      assert.deepEqual(out,JSON.parse(r.body));
      const body=JSON.stringify(method.startsWith('repeat')?{goal:input,...out}:out);
      plan.push({id:r.id,idx,method,body});
    }
  }
  const stream=plan.map(r=>r.body+'\n').join('');
  const files=['plan.mjs','protocol.md','../answers60/lock.json','../answers60/Respond.swift','../answers60/ratings.jsonl'];
  const lock={files:Object.fromEntries(files.map(f=>[f,sha(read(f))])),stream:sha(stream)};
  if(freeze) writeFileSync(new URL('lock.json',import.meta.url),JSON.stringify(lock,null,2)+'\n',{flag:'wx'});
  assert.deepEqual(lock,JSON.parse(read('lock.json')));
  return {plan,stream};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  process.stdout.write((await locked(process.argv[2]==='--freeze')).stream);
