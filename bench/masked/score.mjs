import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {checkRating} from '../scoring.mjs';
import {checked,read} from './plan.mjs';
import {evaluate} from '../context100/grade.mjs';
import {inspect,evaluate60} from '../answers60/score.mjs';
import {prepare,scoreOrder} from '../order60/score.mjs';
import {evaluateValidation} from '../validation100/score.mjs';

// Change only the content verdict on affected items. The evidence and failure
// checks, the unmasked original answer and all primary scores remain intact.
export async function sensitivity(){
  const cases=await checked();
  const votes=read('ratings.jsonl').trimEnd().split('\n').map(JSON.parse);
  assert.equal(votes.length,cases.length);
  const index=new Map();
  const identify=(suite,id,method)=>JSON.stringify([suite,id,method]);
  for(const [i,r] of votes.entries()) {
    assert.equal(cases[i].hash,r.key);
    checkRating(r.a,r.b,r.pass,r.reason);
    for(const {suite,id,method} of cases[i].entries){
      const k=identify(suite,id,method);
      assert(!index.has(k));
      index.set(k,r.pass);
    }
  }
  const result={distinct:votes.length,agreement:votes.filter(v=>v.a===v.b).length,
    affected:index.size,suites:{}};
  function add(suite,id,method,original,support) {
    const bucket=result.suites[suite]??={};
    const score=bucket[method]??={primary:0,masked:0,affected:0,changed:[]};
    const key=identify(suite,id,method);
    let now=original;
    if(index.has(key)) {
      score.affected++;
      now=support&&index.get(key);
      index.delete(key);
    }
    if(now!==original)score.changed.push(id);
    if(original)score.primary++;
    if(now)score.masked++;
  }
  for(const {id,answers} of (await evaluate()).rows)
    for(const [k,v] of Object.entries(answers))add('context100',id,k,v.ok,v.support);
  for(const [suite,data,score] of [['answers60',await inspect(),await evaluate60()],
    ['order60',await prepare(),await scoreOrder()]])
    for(const {method,id,support} of data.items)
      add(suite,id,method,!score.methods[method].wrong.includes(id),support);
  for(const row of Object.values((await evaluateValidation()).rows))
    for(const x of Object.values(row))add('validation100',x.id,x.method,x.ok,x.support);
  assert.equal(index.size,0);
  return result;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(JSON.stringify(await sensitivity(),null,2));
