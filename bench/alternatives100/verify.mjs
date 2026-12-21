import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {digest} from '../v1/cases.mjs';
import {file,records} from './plan.mjs';
import {study} from './score.mjs';

export const files=['design.json','counts.jsonl','schedule.json','answers.jsonl','reader-a.json',
  'reader-b.json','adjudication.json','ratings.jsonl','summary.json'];
export function verified(){
  const lock=JSON.parse(file('recordings.json'));
  assert.deepEqual(Object.keys(lock.files).sort(),[...files].sort());
  for(const name of files)assert.equal(digest(file(name)),lock.files[name],name);
  const out=study();
  assert.deepEqual(out.ratings,records('ratings'));
  assert.deepEqual(out.results,JSON.parse(file('summary.json')));
  assert.equal(out.results.paired[2].moreTokens,0);
  return out;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const {results}=verified();
  console.log('Source alternatives • 100 new queries, '+records('counts').length+
    ' standalone counts, 400 attempts, '+results.readers.distinct+' rated texts verified');
}
