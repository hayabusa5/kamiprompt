import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import kp from '../baseline/kamiprompt.js';
export const dir=fileURLToPath(new URL('./',import.meta.url));
export const read=f=>readFileSync(join(dir,f),'utf8');
export const rows=f=>read(f).trimEnd().split('\n').map(JSON.parse);
export const sha=s=>createHash('sha256').update(s).digest('hex');
export const samples=rows('input.jsonl');
assert.equal(samples.length,60);
export function state(r) {
  const notes=r.notes.map((text,j)=>({id:j+1,source:'human',scope:'work',work:r.id.slice(0,1)+Math.ceil(Number(r.id.slice(1))/2),version:2,recipients:['explore'],
    topic:r.topic,text,referenceStatus:'verified',decisionStatus:'uncommitted',localPermission:true,expired:false}));
  return {work:notes[0].work,version:2,goal:r.request,input:r.request,topics:[r.topic],notes,
    required:[],choices:[],adopted:[],rejected:[]};
}
export const jobs=[];
for (const [i,r] of samples.entries()) {
  assert.equal(r.id,'EFG'[Math.floor(i/20)]+String(i%20+1).padStart(2,'0'));
  if(i%2===1) assert.deepEqual(r.notes,samples[i-1].notes);
  const hints=kp.references(state(r),'explore',384).hints;
  assert.equal(hints.length,3);
  for (const hint of hints) jobs.push(JSON.stringify({request:r.request,memos:[hint.text]}));
}
assert.equal(new Set(jobs).size,180);
export const stream=jobs.join('\n')+'\n';
export function fingerprint() {
  const files=['input.jsonl','gold.jsonl','fixture.mjs','protocol.md','../../apple/VerifyMemo.swift','../../src/kamiprompt.js'];
  const original={'fixture.mjs':'original/fixture.mjs.txt','../../src/kamiprompt.js':'../baseline/kamiprompt.js'};
  return {files:Object.fromEntries(files.map(f=>[f,sha(read(original[f]??f))])),stream:sha(stream)};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  if(process.argv[2]==='--freeze') writeFileSync(join(dir,'lock.json'),JSON.stringify(fingerprint(),null,2)+'\n',{flag:'wx'});
  assert.deepEqual(fingerprint(),JSON.parse(read('lock.json')));
  process.stdout.write(stream);
}
