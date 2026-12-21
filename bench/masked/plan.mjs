import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {sha} from '../context100/plan.mjs';
import {blindReview,verifyAnswers} from '../context100/review.mjs';
import {verifyExtra} from '../context100/grade.mjs';
import {inspect} from '../answers60/score.mjs';
import {prepare} from '../order60/score.mjs';
import {inspectValidation} from '../validation100/score.mjs';
import {blindText,reviewLines} from '../scoring.mjs';

export const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
export async function examples(){
  const initial=verifyAnswers().concat(await verifyExtra());
  const keys=new Map(blindReview(initial).map(x=>[x.key,{question:x.request,
    facts:x.reference===null?[]:[x.reference]}]));
  const byText=new Map();
  function collect(suite,method,id,answer,pair) {
    if(answer.failure) return;
    const text=blindText(answer.text);
    if(text===answer.text.trim())return;
    const {question,facts}=pair;
    const hash=sha(JSON.stringify([question,facts,text]));
    if(!byText.has(hash)) byText.set(hash,{question,facts,text,hash,entries:[]});
    byText.get(hash).entries.push({suite,id,method});
  }
  for (const a of initial) collect('context100',a.method,a.qid,a.response,keys.get(a.key));
  for (const [suite,items] of [['answers60',await inspect()],['order60',await prepare()],
      ['validation100',await inspectValidation()]]) {
    const lookup=new Map(items.blind.map(x=>[x.key,x]));
    for(const r of items.items)collect(suite,r.method,r.id,r.answer,lookup.get(r.reviewKey??r.key));
  }
  return [...byText.values()].sort((a,b)=>a.hash<b.hash?-1:a.hash>b.hash?1:0);
}
export function lock(rows) {
  const paths=['plan.mjs','protocol.md','../scoring.mjs'];
  return {files:Object.fromEntries(paths.map(p=>[p,sha(read(p))])),
    stream:sha(reviewLines(rows)),mapping:sha(JSON.stringify(rows))};
}
export async function checked(){
  const rows=await examples();
  assert.deepEqual(lock(rows),JSON.parse(read('lock.json')));
  return rows;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  process.stdout.write(reviewLines(await checked()));
