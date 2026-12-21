import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {file,records} from './plan.mjs';
import {evaluate,report,aggregate} from './score.mjs';
import {digest} from '../v1/cases.mjs';
import {blind,rate} from '../v1/score.mjs';
import {ballot} from '../v1/blind.mjs';
import {cat} from '../v1/run.mjs';
import {reconcile} from '../v1/grade.mjs';

const json=s=>JSON.parse(file(s+'.json'));
const hash=s=>digest('evidence-v1/'+s);
export const files=['design.json','independent.json','counts.jsonl',
  ...[0,1,2,3].map(i=>'block-'+i+'.jsonl'),
  'reader-a.json','reader-b.json','adjudication.json','ratings.jsonl','summary.json'];

function checkIndependent(){
  const labels=json('independent'),tags=new Set();
  for(const {notes,questions} of records('input')){
    const ordered=notes.slice().sort((a,b)=>hash(a)<hash(b)?-1:1);
    for(const {q,ids} of questions){
      const key=hash(q).slice(0,10);
      tags.add(key);
      assert.deepEqual(labels[key].slice().sort(),ids.map(i=>ordered.indexOf(notes[i-1])+1).sort());
    }
  }
  assert.equal(tags.size,100);
  assert.equal(Object.keys(labels).length,100);
}
export function study(){
  checkIndependent();
  const raw=evaluate(), decisions=json('adjudication');
  const ratings=reconcile(blind(raw),json('reader-a'),json('reader-b'),decisions);
  const rows=rate(raw,ratings), disputed=Object.keys(decisions);
  const atBound=ok=>Object.fromEntries(Object.entries(aggregate(rate(raw,ratings.map(x=>
    disputed.includes(String(x.no))?{...x,ok}:x)))).map(([key,value])=>[key,[value.pair.ok,value.all.ok]]));
  const readers={distinct:ratings.length,disputed:disputed.length,
    sheet:digest(cat(ballot(raw).map(x=>JSON.stringify(x)))),reject:atBound(false),accept:atBound(true)};
  return {rows,ratings,results:{...report(rows),readers}};
}
export function verified(){
  const lock=json('recordings');
  assert.deepEqual(Object.keys(lock.files).sort(),[...files].sort());
  for(const [name,sha] of Object.entries(lock.files))assert.equal(digest(file(name)),sha,name);
  const out=study();
  assert.deepEqual(out.ratings,records('ratings'));
  assert.deepEqual(out.results,json('summary'));
  return out;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const {rows,results}=verified();
  console.log('Order • 100 new queries, '+rows.length+' responses, 300 prompt counts, '+
    results.readers.distinct+' rated texts verified');
}
