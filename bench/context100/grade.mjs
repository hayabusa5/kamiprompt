import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {readRows,sha,read,samples,lines} from './plan.mjs';
import {selections,counterPlan,checkedUsage,arms} from './records.mjs';
import {verifyAnswers,blindReview,itemKey,reviewStream} from './review.mjs';
import {validAnswer,checkRating} from '../scoring.mjs';
import {extraPlan,extraLock,extraArms} from './explore.mjs';

const sum=xs=>xs.reduce((n,v)=>n+v,0);
const count=(xs,test)=>xs.filter(test).length;
const quantile=(xs,q)=>Number([...xs].sort((a,b)=>a-b)[Math.ceil(q*xs.length)-1].toFixed(2));
const ms=xs=>({total:Number(sum(xs).toFixed(1)),p50:quantile(xs,0.5),p95:quantile(xs,0.95)});
const same=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
const selectionMethods=['none','current','first','filtered','filteredFirst','filteredLexical','apple','appleAll'];
export const methods=[...arms,...extraArms];

export async function verifyExtra(sel=selections()) {
  const jobs=await extraPlan(sel);
  const observed=readRows('extra-answers.jsonl'), tokens=readRows('extra-input-counts.jsonl');
  assert.deepEqual(JSON.parse(read('explore-lock.json')),extraLock(jobs));
  assert.equal(observed.length,jobs.length);
  assert.equal(tokens.length,jobs.length);
  return jobs.map(({body,qid,method},i)=>{
    const response=observed[i];
    checkedUsage(response,body,i+1);
    if(!response.failure) {
      assert.equal(typeof response.text,'string');
      assert(Number.isSafeInteger(response.evidence));
    }
    assert.equal(tokens[i].inputHash,sha(body));
    assert(Number.isSafeInteger(tokens[i].tokens) && tokens[i].tokens>0);
    return {qid,method,key:itemKey(qid,response.text??''),response,tokenCount:tokens[i].tokens};
  });
}
export async function additionalReview() {
  const existing=new Set(blindReview().map(r=>r.key));
  return blindReview(await verifyExtra()).filter(r=>!existing.has(r.key));
}

function compare(rows,left,right,field) {
  const wins=[],losses=[];
  for(const row of rows) {
    const a=row[field][left].ok, b=row[field][right].ok;
    if (a!==b) (a?wins:losses).push(row.id);
  }
  // Two-sided exact paired sign test on discordant pairs, descriptive only.
  const n=wins.length+losses.length, k=Math.min(wins.length,losses.length);
  let term=1, cumulative=1;
  for(let i=1;i<=k;i++){term*=(n+1-i)/i;cumulative+=term;}
  return {left,right,wins,losses,tied:rows.length-n,pairedP:Math.min(1,2*cumulative/(2**n))};
}

export async function evaluate(includeExtra=true) {
  const sel=selections(), gold=readRows('gold.jsonl');
  const forward=sel.filter(x=>!x.reverse), reverse=sel.filter(x=>x.reverse);
  assert.equal(gold.length,100);
  assert.deepEqual([0,1,2].map(g=>count(gold,x=>x.gold===g)),[40,30,30]);
  const tokens=readRows('input-counts.jsonl'), bodies=counterPlan(sel);
  const counts=new Map();
  assert.equal(tokens.length,bodies.length);
  for(const [i,t] of tokens.entries()) {
    assert.equal(t.inputHash,sha(bodies[i]));
    assert(Number.isSafeInteger(t.tokens) && t.tokens>0);
    counts.set(bodies[i],t.tokens);
  }
  const answers=verifyAnswers(sel), ratings=readRows('ratings.jsonl');
  // Preserve the old adjudication and both original votes. Exactly one
  // consensus override was removed, without changing either reviewer's vote.
  const original=readRows('ratings-v020.jsonl');
  assert.equal(ratings.length,original.length);
  const corrections=[];
  for(const [i,old] of original.entries()) {
    const now=ratings[i];
    if(old.passes===now.passes) { assert.deepEqual(old,now); continue; }
    assert.deepEqual(now.independent,old.independent);
    assert.equal(now.key,old.key);
    assert(now.independent.every(x=>x===now.passes));
    assert(now.why?.trim()&&old.why?.trim());
    corrections.push(now.key);
  }
  assert.deepEqual(corrections,['f4348e320c86451c']);
  if (includeExtra) {
    answers.push(...await verifyExtra(sel));
    ratings.push(...readRows('extra-ratings.jsonl'));
  }
  const verdict=new Map(ratings.map(r=>[r.key,r]));
  assert.equal(verdict.size,ratings.length);
  const distinct=blindReview(answers);
  assert.equal(verdict.size,distinct.length);
  for(const r of distinct) {
    const v=verdict.get(r.key);
    assert(Array.isArray(v?.independent) && v.independent.length===2);
    checkRating(...v.independent,v.passes,v.why);
    if (r.answer==='情報不足') assert.equal(v.passes,r.reference===null);
  }
  const rows=[];
  for(const [i,x] of forward.entries()) {
    const g=gold[i], y=reverse[i], s=samples[i];
    assert.equal(s.id,g.id);assert.equal(s.id,x.qid);assert.equal(s.id,y.qid);
    const expected=g.gold?[g.gold]:[];
    const d={id:s.id,expected,reason:x.reason,votes:x.votes.map(v=>v.useful??null),selection:{},answers:{}};
    const failed=x.reason==='failure';
    const yes=failed?[]:x.votes.filter(v=>v.useful).map(v=>v.id);
    for(const [name,ids] of Object.entries({...x.methods,appleAll:yes})) {
      const exclude=s.gate.startsWith('rejected')?Number(s.gate.at(-1)):null;
      const ok=same(ids,expected) && !(failed&&name.startsWith('apple'));
      const p=name==='appleAll'?undefined:JSON.stringify(x.packets[name]);
      const rev=name==='appleAll'?y.votes.filter(v=>v.useful).map(v=>v.id):y.methods[name];
      d.selection[name]={ids,ok,hit:g.gold!==0&&ids.includes(g.gold),
        missing:expected.filter(v=>!ids.includes(v)).length,
        extra:ids.filter(v=>v!==g.gold).length,rejected:ids.includes(exclude),
        stable:same(ids,rev),tokens:p?counts.get(p):null};
      if(p) assert(d.selection[name].tokens>0);
    }
    for(const r of answers.filter(z=>z.qid===s.id)) {
      const v=r.response;
      const selection=(r.method==='compact'?'filtered':r.method==='compactAppleAll'?'appleAll':r.method);
      const model=selection.startsWith('apple');
      const failure=!!v.failure||(model&&failed);
      const support=!failure && v.evidence===g.gold && (g.gold===0||d.selection[selection].hit) &&
        validAnswer(v.text,g.gold!==0);
      const content=!failure && verdict.get(r.key).passes;
      const judgeMs=model?sum(x.votes.map(v=>v.milliseconds)):0;
      const effectiveTokens=r.tokenCount??d.selection[selection].tokens;
      assert(effectiveTokens>0);
      if(selection==='appleAll' && r.method==='appleAll') d.selection.appleAll.tokens=effectiveTokens;
      assert(!(r.method in d.answers));
      d.answers[r.method]={key:r.key,ok:support&&content,support,content,failed:failure,
        tokens:effectiveTokens,input:v.inputTokens??null,output:v.outputTokens??null,
        ms:v.milliseconds,totalMs:v.milliseconds+judgeMs};
    }
    assert.equal(Object.keys(d.answers).length,includeExtra?7:4);
    rows.push(d);
  }
  const votes=forward.flatMap(r=>r.votes);
  const result={questions:100,required:60,empty:40,judging:{
    calls:votes.length,failures:count(votes,x=>x.failure),input:sum(votes.map(v=>v.inputTokens??0)),
    cached:sum(votes.map(v=>v.cachedInputTokens??0)),output:sum(votes.map(v=>v.outputTokens??0)),
    timeMs:ms(forward.map(r=>sum(r.votes.map(v=>v.milliseconds)))),
    ambiguous:count(forward,r=>r.reason==='ambiguous'),
    changedVotes:sum(forward.map((r,i)=>count(r.votes,v=>v.useful!==reverse[i].votes.find(x=>x.id===v.id).useful))),
    reverseFailures:count(reverse.flatMap(x=>x.votes),v=>v.failure)},
    selection:{},answers:{},review:{distinct:distinct.length,agreement:count(ratings,v=>v.independent[0]===v.independent[1]),
      corrections:corrections.map(key=>({key,affected:answers.filter(r=>r.key===key).map(({qid,method})=>[qid,method])}))}};
  for(const k of selectionMethods) {
    const rs=rows.map(r=>r.selection[k]);
    result.selection[k]={exact:count(rs,r=>r.ok),hit:count(rs,r=>r.hit),
      skip:count(rows,r=>!r.expected.length&&r.selection[k].ok),missing:sum(rs.map(r=>r.missing)),
      extra:sum(rs.map(r=>r.extra)),contaminated:count(rs,r=>r.extra>0),
      rejected:count(rs,r=>r.rejected),stable:count(rs,r=>r.stable),
      tokens:rs.every(r=>r.tokens!=null)?sum(rs.map(r=>r.tokens)):null,
      byDomain:[...'ABCD'].map(d=>count(rows,r=>r.id[0]===d&&r.selection[k].ok)),
      byGroup:[0,1,2,3,4].map(i=>count(rows,r=>Math.floor((Number(r.id.slice(1))-1)/5)===i&&r.selection[k].ok))};
  }
  for(const k of includeExtra?methods:arms) {
    const rs=rows.map(r=>r.answers[k]);
    const usesApple=['apple','appleAll','compactAppleAll'].includes(k);
    const input=sum(rs.map(r=>r.input??0)), output=sum(rs.map(r=>r.output??0));
    result.answers[k]={support:count(rs,r=>r.support),content:count(rs,r=>r.content),joint:count(rs,r=>r.ok),
      positive:count(rows,r=>r.expected.length&&r.answers[k].ok),skip:count(rows,r=>!r.expected.length&&r.answers[k].ok),
      failed:count(rs,r=>r.failed),tokens:sum(rs.map(r=>r.tokens)),input,output,
      withJudgeInput:input+(usesApple?result.judging.input:0),withJudgeOutput:output+(usesApple?result.judging.output:0),
      timeMs:ms(rs.map(r=>r.ms)),totalMs:ms(rs.map(r=>r.totalMs)),
      byDomain:[...'ABCD'].map(d=>count(rows,r=>r.id[0]===d&&r.answers[k].ok))};
  }
  result.pairedAnswers=(includeExtra?methods:arms).slice(1).map(k=>compare(rows,k,'current','answers'));
  result.pairedSelections=['apple','filtered','filteredLexical','appleAll'].map(k=>compare(rows,k,'current','selection'));
  return {result,rows};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const flag=process.argv[2];
  if(flag==='--blind') process.stdout.write(reviewStream(await additionalReview()));
  else {
    const {result,rows}=await evaluate(flag!=='--primary');
    if(flag==='--rows') process.stdout.write(lines(rows));
    else console.log(JSON.stringify(result,null,2));
  }
}
