import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {samples,rows,sha} from '../context60/fixture.mjs';
import {locked,records,arms,observations} from './plan.mjs';
import {checkedUsage} from '../context100/records.mjs';
import {blindText,checkRating,reviewLines,validAnswer} from '../scoring.mjs';

export async function inspect(load=locked, read=records) {
  const {plan}=await load();
  const gold=rows('gold.jsonl');
  const answers=read('answers.jsonl'), tokens=read('input-counts.jsonl');
  assert.equal(answers.length,plan.length);
  assert.equal(tokens.length,plan.length);
  assert.equal(gold.length,samples.length);
  const review=new Map();
  const items=plan.map(({idx,id,method,body},j)=>{
    const answer=answers[j], count=tokens[j], target=gold[idx].gold;
    checkedUsage(answer,body,j+1);
    assert.equal(gold[idx].id,id);
    assert.equal(count.inputHash,sha(body));
    assert(Number.isSafeInteger(count.tokens)&&count.tokens>0);
    const entry={idx,id,method,body,answer,tokens:count.tokens,target};
    if(answer.failure) return {...entry,support:false};
    assert(Array.isArray(answer.evidence)&&answer.evidence.every(Number.isSafeInteger));
    assert.equal(typeof answer.text,'string');
    const key=sha(JSON.stringify([id,answer.text]));
    const sample=samples[idx];
    review.set(key,{key,question:sample.request,facts:target.map(x=>sample.notes[x-1]),text:blindText(answer.text)});
    const ids=(JSON.parse(body).references??[]).map(h=>h.id);
    const support=JSON.stringify(answer.evidence.slice().sort((a,b)=>a-b))===JSON.stringify(target)
      && target.every(x=>ids.includes(x)) && validAnswer(answer.text,target.length>0);
    return {...entry,key,support};
  });
  const blind=[...review.values()].sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
  return {items,blind};
}
export async function evaluate60(){
  const {items,blind}=await inspect();
  const ratings=records('ratings.jsonl');
  return grade(items,blind,ratings,arms,['appleAll','compactAppleAll']);
}
export function grade(items,blind,ratings,methods,usingJudge){
  const rated=new Map();
  assert.equal(ratings.length,blind.length);
  for(const [i,row] of ratings.entries()) {
    assert.equal(row.key,blind[i].key);
    checkRating(row.a,row.b,row.pass,row.reason);
    rated.set(row.key,row.pass);
  }
  const result={questions:60,scenes:30,answers:items.length,distinct:blind.length,
    agreement:ratings.filter(r=>r.a===r.b).length,methods:{}};
  const sum=(items,f)=>items.reduce((n,x)=>n+(f(x)??0),0);
  for(const name of methods){
    const rs=items.filter(x=>x.method===name);
    assert.equal(rs.length,60);
    const ok=x=>x.support&&rated.get(x.key);
    const vs=usingJudge.includes(name)?observations:[];
    const times=rs.map(x=>x.answer.milliseconds+sum(vs.slice(3*x.idx,3*x.idx+3),y=>y.milliseconds));
    result.methods[name]={
      support:rs.filter(x=>x.support).length,content:rs.filter(x=>rated.get(x.key)).length,
      joint:rs.filter(ok).length, byNeeded:[0,1,2].map(n=>rs.filter(x=>x.target.length===n&&ok(x)).length),
      both:rs.filter((x,i)=>i%2===0&&ok(x)&&ok(rs[i+1])).length,
      failed:rs.filter(x=>x.answer.failure).length,
      json:sum(rs,x=>x.tokens),input:sum(rs,x=>x.answer.inputTokens),
      withJudgeInput:sum(rs,x=>x.answer.inputTokens)+sum(vs,x=>x.inputTokens),
      withJudgeOutput:sum(rs,x=>x.answer.outputTokens)+sum(vs,x=>x.outputTokens),
      totalMs:+sum(times,x=>x).toFixed(2), wrong:rs.filter(x=>!ok(x)).map(x=>x.id)};
  }
  return result;
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  if(process.argv[2]==='--blind') {
    const {blind}=await inspect();
    process.stdout.write(reviewLines(blind));
  } else console.log(JSON.stringify(await evaluate60(),null,2));
}
