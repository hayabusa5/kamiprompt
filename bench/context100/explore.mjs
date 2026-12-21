// Exploratory. The initial verdicts are reused; no new relevance votes or restarts.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {sha,read,state,samples,role,input} from './plan.mjs';
import {selections} from './records.mjs';
import api from '../baseline/context.js';
export const extraArms=['appleAll','compact','compactAppleAll'];

export async function projected(x, row) {
  const s=state(row);
  const judge=async ({request,memo})=>{
    const vote=x.votes.find(v=>v.inputHash===sha(input(request,memo)));
    if (!vote || vote.failure) throw Error('Unknown or failed vote');
    return vote.useful;
  };
  const filtered=api.packContext(s,role);
  assert.deepEqual(filtered.packet,x.packets.filtered);
  const single=await api.selectContext(()=>s,role,judge,{mode:'unique'});
  assert.deepEqual(single.packet,x.packets.apple);
  const all=await api.selectContext(()=>s,role,judge,{mode:'all'});
  assert.equal(all.judged,x.votes.length);
  assert.deepEqual((all.packet.references??[]).map(n=>n.id),x.votes.filter(v=>v.useful).map(v=>v.id));
  return {single,all,filtered};
}
export async function extraPlan(sel=selections()) {
  const jobs=[];
  for(const [i,x] of sel.filter(rec=>!rec.reverse).entries()) {
    const {all,filtered}=await projected(x,samples[i]);
    const forms={appleAll:JSON.stringify(all.packet),compact:filtered.prompt,compactAppleAll:all.prompt};
    for(let j=0;j<3;j++) {
      const method=extraArms[(i+j)%3];
      jobs.push({qid:x.qid,method,body:forms[method]});
    }
  }
  return jobs;
}
export const textsFor=jobs=>jobs.map(j=>j.body+'\n').join('');
export function extraLock(jobs) {
  const files=['explore.mjs','exploratory.md','observed.jsonl','Respond.swift','input.jsonl','gold.jsonl'];
  return {files:Object.fromEntries(files.map(f=>[f,sha(read(f==='explore.mjs'?'original/explore.mjs.txt':f))])),stream:sha(textsFor(jobs))};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const jobs=await extraPlan();
  if(process.argv[2]==='--plan') console.log(JSON.stringify(extraLock(jobs),null,2));
  else if(process.argv[2]==='--respond') process.stdout.write(textsFor(jobs));
  else throw Error('Use --plan or --respond');
}
