import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {writeFileSync} from 'node:fs';
import {pool,eligible,get,limits} from './plan.mjs';
import {sha,readRows,samples} from '../context100/plan.mjs';
export const memos=pool.filter(eligible).map(n=>n.text);
export const body=JSON.stringify({memos,queries:samples.map(x=>x.request)});
function check(make=false){
  const files=['Embed.swift','semantic.mjs','semantic.md','lock.json'];
  const expected={files:Object.fromEntries(files.map(f=>[f,sha(get(f))])),input:sha(body)};
  if(make)writeFileSync(new URL('semantic-lock.json',import.meta.url),JSON.stringify(expected,null,2)+'\n',{flag:'wx'});
  assert.deepEqual(expected,JSON.parse(get('semantic-lock.json')));
}
export function semantic(){
  check();
  const {dimension,revision,rows,loadMs,memoMs,lookupMs,inputHash}=JSON.parse(get('embedding.json'));
  assert.equal(inputHash,sha(body));
  assert.equal(rows.length,samples.length);
  for(const t of [loadMs,memoMs,lookupMs]) assert(Number.isFinite(t)&&t>=0);
  const gold=readRows('gold.jsonl'),ks=memos.map((_,i)=>i);
  const ranks={mean:[],tokens:[],combined:[]};
  for (const [i,row] of rows.entries()) {
    assert.deepEqual(row.mean.slice().sort((a,b)=>a-b),ks);
    assert.deepEqual(row.tokens.slice().sort((a,b)=>a-b),ks);
    assert.equal(gold[i].id,samples[i].id);
    if(!gold[i].gold) continue;
    const id=memos.indexOf(samples[i].notes[gold[i].gold-1]);
    assert(id>=0);
    const scores=ks.map(k=>1/(61+row.mean.indexOf(k))+1/(61+row.tokens.indexOf(k)));
    const combined=ks.slice().sort((a,b)=>scores[b]-scores[a]||a-b);
    for(const [m,order] of Object.entries({...row,combined}))ranks[m].push(order.indexOf(id)+1);
  }
  assert.equal(ranks.mean.length,60);
  const metrics=Object.fromEntries(Object.entries(ranks).map(([k,rs])=>[k,limits.map(n=>rs.filter(r=>r<=n).length)]));
  return {dimension,revision,limits,metrics,loadMs,memoMs,lookupMs};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  if(process.argv.includes('--input')) {
    check(process.argv.includes('--freeze'));
    console.log(body);
  } else console.log(JSON.stringify(semantic(),null,2));
}
