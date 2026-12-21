// The model consumes only the single-memo JSON lines. No answer key is read here.
import kp from '../baseline/kamiprompt.js';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';

export const dir = fileURLToPath(new URL('./', import.meta.url));
export const read = f => readFileSync(join(dir, f), 'utf8');
export const lines = rows => rows.map(x => JSON.stringify(x)).join('\n')+'\n';
export const readRows = f => read(f).trimEnd().split('\n').map(x => JSON.parse(x));
export const sha = x => createHash('sha256').update(x).digest('hex');
export const samples = readRows('input.jsonl');
export const budget = 384, role = 'explore';
assert.equal(samples.length, 100);
assert.equal(new Set(samples.flatMap(r=>[r.request,...r.notes])).size, 300);
export function state(r, reverse = false) {
  const notes = r.notes.map((text, j) => {
    const id = j+1;
    const is = condition => r.gate === condition+id;
    return {id,source:'human',scope:'work',work:is('other')?'elsewhere':r.id,version:is('old')?1:2,
      recipients:[is('role')?'predict':role],topic:r.topic,text,referenceStatus:'verified',
      decisionStatus:is('rejected')?'rejected':'uncommitted',localPermission:true,expired:false};
  });
  if (reverse) notes.reverse();
  return {work:r.id,version:2,input:r.request,goal:r.request,topics:[r.topic],notes,
    required:[],choices:[],adopted:[],rejected:[]};
}
export function eligible(s) {
  const notes=s.notes.filter(n=>n.referenceStatus==='verified' && ['adopted','uncommitted'].includes(n.decisionStatus)
    && !s.rejected.includes(n.id) && (n.decisionId==null || !s.rejected.includes(n.decisionId))
    && n.expired===false && n.localPermission===true);
  return kp.references({...s,notes},role,Number.MAX_SAFE_INTEGER).hints.filter(h=>kp.bytes([h])<=budget);
}
export function input(request, memo) {
  return JSON.stringify({request,memos:[memo]});
}
function grams(t) {
  const chars = Array.from(t.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,''));
  return new Set(chars.slice(1).map((x,i)=>chars[i]+x));
}
function lexical(s, hints) {
  const q=grams(s.input), scores=hints.map(n=>[...grams(n.text)].filter(x=>q.has(x)).length);
  const best=Math.max(0,...scores);
  if(!best || scores.filter(s=>s===best).length!==1) return [];
  return [hints[scores.indexOf(best)].id];
}
export function controls(s) {
  const {hints,audit}=kp.references(s,role,budget);
  assert(!audit.some(x=>x.reason==='budget'));
  const kept=eligible(s);
  const current=hints.map(n=>n.id), filtered=kept.map(n=>n.id);
  return {current,first:current.slice(0,1),filtered,filteredFirst:filtered.slice(0,1),
    filteredLexical:lexical(s,kept),none:[]};
}
export function packet(s,ids) {
  const p=kp.project({...s,notes:s.notes.filter(n=>ids.includes(n.id))},role,budget);
  assert.deepEqual((p.references??[]).map(x=>x.id),ids);
  return p;
}
export function combine(votes) {
  if(votes.some(v=>v.failure)) return {ids:[],reason:'failure'};
  const yes=votes.filter(v=>v.useful).map(v=>v.id);
  return yes.length===1?{ids:yes,reason:'selected'}:{ids:[],reason:yes.length?'ambiguous':'skip'};
}
export const jobs = [];
for (const reverse of [false,true]) {
  for (const [i,r] of samples.entries()) {
    const n=i%25+1;
    assert.equal(r.id,'ABCD'[Math.floor(i/25)]+String(n).padStart(2,'0'));
    const gate=n<=20?'both':['old','rejected','other','role','rejected'][n-21]+
      (1 + ((n-21+Math.floor(i/25))%2));
    assert.equal(r.gate,gate);
    const s=state(r,reverse), c=controls(s);
    assert.deepEqual(c.filtered, s.notes.map(n=>n.id).filter(id=>!gate.endsWith(String(id))));
    assert.deepEqual(packet(s,c.current),kp.project(s,role,budget));
    for (const h of eligible(s)) {
      const line=input(s.input,h.text);
      jobs.push({qid:r.id,id:h.id,reverse,line});
    }
  }
}
assert.equal(jobs.length,360);
export const stream=jobs.map(j=>j.line+'\n').join('');
export function fingerprint() {
  const files = ['input.jsonl','gold.jsonl','plan.mjs','protocol.md','../../apple/VerifyMemo.swift','../../src/kamiprompt.js'];
  const original={'plan.mjs':'original/plan.mjs.txt','../../src/kamiprompt.js':'../baseline/kamiprompt.js'};
  return {files:Object.fromEntries(files.map(f=>[f,sha(read(original[f]??f))])), stream:sha(stream)};
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  if(process.argv[2]==='--freeze') {
    writeFileSync(join(dir,'lock.json'),JSON.stringify(fingerprint(),null,2)+'\n',{flag:'wx'});
  }
  assert.deepEqual(fingerprint(),JSON.parse(read('lock.json')));
  process.stdout.write(stream);
}
