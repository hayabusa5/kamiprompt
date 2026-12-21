import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {sha} from '../context100/plan.mjs';
import {checkedUsage} from '../context100/records.mjs';
import {generate,arms,ids,get,records,samples,required} from './plan.mjs';
import {blindText,checkRating,reviewLines,validAnswer} from '../scoring.mjs';
import {isDeepStrictEqual} from 'node:util';

function checkKey(){
  const keys=records('gold.jsonl');
  const {independent,extra,notes}=JSON.parse(get('blind-check.json'));
  assert.equal(keys.length,100);
  const target=new Map(keys.map(k=>[k.id,k]));
  assert.equal(target.size,100);
  assert.deepEqual(['direct','paraphrase','pair','missing'].map(k=>keys.filter(x=>x.kind===k).length),[25,25,25,25]);
  for (const sample of samples) {
    const {id,scene}=sample,{gold,kind}=target.get(id);
    assert.equal(gold.length,kind==='pair'?2:kind==='missing'?0:1);
    assert.deepEqual([...new Set(gold)].sort(),gold);
    assert(gold.every(n=>sample.notes[n-1].gate==='valid'));
    if(extra[scene]) assert.deepEqual(extra[scene]['abcd'.indexOf(id.at(-1))],gold);
    if(JSON.stringify(independent[id])!==JSON.stringify(gold)) assert(notes[id]&&extra[scene]);
  }
  return target;
}

export async function inspectValidation(){
  const {outputs}=await generate();
  const key=checkKey(), reviews=new Map();
  const answers=records('answers.jsonl'),counts=records('input-counts.jsonl');
  assert.equal(answers.length,outputs.length);
  assert.equal(counts.length,outputs.length);
  const items=outputs.map(({id,scene,method,body,votes,idx},j)=>{
    const sample=samples[idx], answer=answers[j],count=counts[j],{kind,gold}=key.get(id);
    const chosen=ids(JSON.parse(body));
    const failure=!!answer.failure||votes.some(x=>x.failure);
    checkedUsage(answer,body,j+1);
    assert.equal(count.inputHash,sha(body));
    assert(Number.isSafeInteger(count.tokens)&&count.tokens>0);
    const obj={id,scene,method,body,chosen,votes,answer,gold,kind,failed:failure,tokens:count.tokens,
      rejected:chosen.filter(n=>sample.notes[n-1].gate==='rejected').length};
    if(answer.failure) return {...obj,support:false};
    assert(Array.isArray(answer.evidence)&&answer.evidence.every(Number.isSafeInteger));
    assert.equal(typeof answer.text,'string');
    const reviewKey=sha(JSON.stringify([id,answer.text]));
    reviews.set(reviewKey,{key:reviewKey,question:sample.request,
      facts:gold.map(n=>sample.notes[n-1].text),text:blindText(answer.text)});
    const support=!failure&&JSON.stringify(answer.evidence.slice().sort((a,b)=>a-b))===JSON.stringify(gold)&&
      gold.every(x=>chosen.includes(x))&&validAnswer(answer.text,gold.length>0);
    return {...obj,reviewKey,support};
  });
  const blind=[...reviews.values()].sort((x,y)=>x.key<y.key?-1:x.key>y.key?1:0);
  return {items,blind};
}
const sum=(xs,f)=>xs.reduce((n,x)=>n+(f(x)??0),0);
export function countKept(items) {
  return items.filter(x=>isDeepStrictEqual(JSON.parse(x.body).required,required)).length;
}
export async function evaluateValidation(){
  const {items,blind}=await inspectValidation();
  const ratings=records('ratings.jsonl'),rated=new Map();
  assert.equal(ratings.length,blind.length);
  for(const [i,r] of ratings.entries()){
    assert.equal(r.key,blind[i].key);
    checkRating(r.a,r.b,r.pass,r.reason);
    rated.set(r.key,r.pass);
  }
  const result={questions:100,scenes:25,answers:items.length,distinct:blind.length,
     agreement:ratings.filter(r=>r.a===r.b).length,requiredKept:countKept(items),methods:{}};
  const rows=Object.fromEntries(samples.map(q=>[q.id,{}]));
  for(const x of items) {
    x.content=!x.failed&&!!rated.get(x.reviewKey);
    x.ok=x.support&&x.content;
    rows[x.id][x.method]=x;
  }
  for(const method of arms) {
    const rs=items.filter(x=>x.method===method);
    assert.equal(rs.length,100);
    const vs=rs.flatMap(x=>x.votes);
    const wins=rs.filter(x=>x.ok&&!rows[x.id].current.ok).map(x=>x.id);
    const losses=rs.filter(x=>!x.ok&&rows[x.id].current.ok).map(x=>x.id);
    const byKind={};
    for(const k of ['direct','paraphrase','pair','missing'])
      byKind[k]=rs.filter(x=>x.kind===k&&x.ok).length;
    const scenes=[...new Set(rs.map(x=>x.scene))];
    assert(scenes.every(s=>rs.filter(x=>x.scene===s).length===4));
    const full=scenes.filter(s=>rs.filter(x=>x.scene===s).every(x=>x.ok)).length;
    const times=rs.map(x=>x.answer.milliseconds+sum(x.votes,v=>v.milliseconds)).sort((a,b)=>a-b);
    result.methods[method]={
      joint:rs.filter(x=>x.ok).length, support:rs.filter(x=>x.support).length,
      content:rs.filter(x=>x.content).length,byKind,fullScenes:full,
      hit:sum(rs,x=>x.gold.filter(n=>x.chosen.includes(n)).length),
      extra:sum(rs,x=>x.chosen.filter(n=>!x.gold.includes(n)).length),
      exact:rs.filter(x=>JSON.stringify(x.gold)===JSON.stringify(x.chosen.slice().sort((a,b)=>a-b))&&
        !x.votes.some(v=>v.failure)).length,
      rejected:sum(rs,x=>x.rejected),failed:rs.filter(x=>x.failed).length,
      json:sum(rs,x=>x.tokens),judgeCalls:vs.length,judgeInput:sum(vs,x=>x.inputTokens),
      withJudgeInput:sum(vs,x=>x.inputTokens)+sum(rs,x=>x.answer.inputTokens),
      withJudgeOutput:sum(vs,x=>x.outputTokens)+sum(rs,x=>x.answer.outputTokens),
      totalMs:+sum(times,x=>x).toFixed(2),medianMs:+((times[49]+times[50])/2).toFixed(2),
      wins,losses
    };
  }
  return {result,rows};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  if(process.argv[2]==='--blind'){
    const {blind}=await inspectValidation();
    process.stdout.write(reviewLines(blind));
  } else console.log(JSON.stringify((await evaluateValidation()).result,null,2));
}
