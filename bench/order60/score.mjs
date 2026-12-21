import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {inspect,grade} from '../answers60/score.mjs';
import {reviewLines} from '../scoring.mjs';
import {locked,records,arms} from './plan.mjs';

export async function prepare() {
  const {items,blind}=await inspect(locked,records);
  const prior=new Map(records('../answers60/ratings.jsonl').map(x=>[x.key,x]));
  const novel=blind.filter(x=>!prior.has(x.key));
  return {items,blind,prior,novel};
}
export async function scoreOrder() {
  const {items,blind,prior,novel}=await prepare();
  const added=records('ratings.jsonl');
  assert.deepEqual(added.map(x=>x.key),novel.map(x=>x.key));
  const merged=new Map([...prior,...added.map(x=>[x.key,x])]);
  return {...grade(items,blind,blind.map(x=>merged.get(x.key)),arms,['lastApple','repeatApple']),
    reused:blind.length-novel.length,novel:novel.length};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  if(process.argv[2]==='--blind'){
    const {novel}=await prepare();
    process.stdout.write(reviewLines(novel));
  } else console.log(JSON.stringify(await scoreOrder(),null,2));
}
