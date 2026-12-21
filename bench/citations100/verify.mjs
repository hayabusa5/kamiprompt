import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {file,records} from './plan.mjs';
import {evaluate,expand,report} from './score.mjs';
import {digest} from '../v1/cases.mjs';
import {cat} from '../v1/run.mjs';
import {blind} from '../v1/score.mjs';
import {ballot} from '../v1/blind.mjs';
import {reconcile} from '../v1/grade.mjs';

const json=name=>JSON.parse(file(name+'.json'));
export const files=['design.json','counts.jsonl',...[0,1,2,3].map(i=>'block-'+i+'.jsonl'),
  'reader-a.json','reader-b.json','adjudication.json','ratings.jsonl','summary.json'];
export function study(){
  const raw=evaluate(),decisions=json('adjudication');
  const sheet=ballot(raw);
  const readVerified=name=>{
    const reader=json(name);
    assert.equal(Object.keys(reader.marks).length,sheet.length);
    for(const {no,text} of sheet){
      const mark=reader.marks[no];
      assert(typeof mark==='string'&&mark.trim()&&text.includes(mark),name+' #'+no);
    }
    return reader;
  };
  const ratings=reconcile(blind(raw),readVerified('reader-a'),readVerified('reader-b'),decisions);
  const rows=expand(raw,ratings);
  const bound=ok=>{
    const alternatives=expand(raw,ratings.map(x=>Object.hasOwn(decisions,x.no)?{...x,ok}:x));
    const out={};
    for(const {job,ok} of alternatives)out[job.method]=(out[job.method]??0)+Number(ok);
    return out;
  };
  const readers={distinct:ratings.length,disputed:Object.keys(decisions).length,
    sheet:digest(cat(sheet.map(x=>JSON.stringify(x)))),reject:bound(false),accept:bound(true)};
  const results=report(rows);
  // The models produced only the four raw streams. Checking reuses those
  // calls, and omitting calls when the plan is empty is a counterfactual.
  for(const [method,value] of Object.entries(results.methods)){
    value.estimatedCost=method.endsWith('-skip');
  }
  return {rows,ratings,results:{...results,readers}};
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
  const {results}=verified();
  console.log('Citations • 100 new queries, 400 responses, 200 prompt counts, '+
    results.readers.distinct+' rated texts verified');
}
