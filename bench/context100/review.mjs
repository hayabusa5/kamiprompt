import assert from 'node:assert/strict';
import {sha, read, readRows, samples} from './plan.mjs';
import {blindText,reviewLines} from '../scoring.mjs';
import {answerPlan, selections, counterPlan, checkedUsage} from './records.mjs';
import {pathToFileURL} from 'node:url';
export const itemKey = (id,text) => sha(JSON.stringify([id,text])).slice(0,16);
export function verifyAnswers(sel=selections()) {
  const plan=answerPlan(sel), answers=readRows('answers.jsonl');
  const lock=JSON.parse(read('answer-lock.json'));
  for(const [file,digest] of Object.entries(lock.files)) assert.equal(sha(read(file)),digest,file);
  assert.equal(sha(plan.map(x=>x.body+'\n').join('')),lock.answerStream);
  assert.equal(sha(counterPlan(sel).join('\n')+'\n'),lock.counterStream);
  assert.equal(answers.length,plan.length);
  return plan.map(({body,method,qid},i)=>{
    const response=answers[i];
    checkedUsage(response,body,i+1);
    if (!response.failure) {
      assert(Number.isSafeInteger(response.evidence));
      assert.equal(typeof response.text,'string');
    }
    return {key:itemKey(qid,response.text??''),qid,method,response};
  });
}
// One review per distinct (question, response) with no method, order, or evidence id.
export function blindReview(answers=verifyAnswers()) {
  const reviews=new Map();
  const gold=readRows('gold.jsonl');
  for(const {qid,key,response} of answers) {
    if(response.failure) continue;
    const row=samples.find(s=>s.id===qid);
    const expected=gold.find(g=>g.id===qid).gold;
    const entry={qid,key,request:row.request,reference:row.notes[expected-1]??null,answer:blindText(response.text)};
    if(reviews.has(key)) assert.deepEqual(reviews.get(key),entry);
    reviews.set(key,entry);
  }
  return [...reviews.values()].sort((a,b)=>a.qid.localeCompare(b.qid)||a.key.localeCompare(b.key));
}
export const reviewStream=rows=>reviewLines(rows.map(r=>({question:r.request,
    facts:r.reference===null?[]:[r.reference],text:r.answer})));
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) process.stdout.write(reviewStream(blindReview()));
