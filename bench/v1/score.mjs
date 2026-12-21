import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {digest,lines} from './cases.mjs';
import {plan,arms,usage} from './run.mjs';

const normalized=s=>s.normalize('NFKC').replace(/\s/gu,'').toLowerCase();
const total=(xs,f)=>xs.reduce((a,x)=>a+Number(f(x)),0);
const equalIds=(a,b)=>a.length===b.length && [...a].sort((x,y)=>x-y).every((x,i)=>x===b[i]);
export function evidence({gold},ids) {
  const hits=ids.filter(x=>gold.includes(x)).length;
  return {hits,extra:ids.length-hits,exact:equalIds(ids,gold),
    complete:gold.length>0&&hits===gold.length,abstain:gold.length===0&&!ids.length};
}
export function checkAnswer(job,response) {
  const {t,ids}=job, {gold,answers}=t;
  if(response.failure)return {cited:false,literal:false};
  const {text,evidence:refs}=response;
  assert(typeof text==='string'&&Array.isArray(refs)&&refs.every(Number.isSafeInteger));
  const cited=equalIds(refs,gold)&&gold.every(x=>ids.includes(x));
  const literal=cited&&(gold.length===0?text.trim()==='情報不足':
    answers.every(v=>normalized(text).includes(normalized(v))));
  return {cited,literal};
}

// The blind view contains only distinct candidate texts with valid evidence.
// Empty/no-evidence questions have one machine-checked admissible response.
const key=(t,s)=>digest(JSON.stringify([t.id,s]));
export function blind(rows) {
  const candidates=new Map();
  for(const {cited,job:{t},response:{text}} of rows) {
    if(!cited||!t.gold.length)continue;
    candidates.set(key(t,text),{q:t.brief.input,notes:t.gold.map(id=>t.brief.notes[id-1].text),text});
  }
  return Array.from(candidates.keys()).sort().map((k,i)=>({no:i+1,key:k,...candidates.get(k)}));
}
export async function evaluate(split) {
  const jobs=await plan(split), answers=lines(split+'-answers.jsonl'), counts=lines(split+'-counts.jsonl');
  assert.equal(jobs.length,answers.length);
  assert.equal(jobs.length,counts.length);
  return jobs.map((job,i)=>{
    const {prompt,t,ids}=job, response=answers[i], count=counts[i];
    usage(response,prompt,i+1);
    assert.equal(count.inputHash,digest(prompt));
    assert(Number.isSafeInteger(count.tokens)&&count.tokens>0);
    return {job,response,bare:count.tokens,...evidence(t,ids),...checkAnswer(job,response)};
  });
}
export function rate(rows,ratings) {
  const review=blind(rows);
  assert.equal(review.length,ratings.length);
  const byKey=new Map();
  for(const [i,item] of review.entries()){
    const r=ratings[i];
    assert.equal(r.no,item.no);
    assert.equal(r.key,item.key);
    assert.equal(typeof r.ok,'boolean');
    byKey.set(item.key,r.ok);
  }
  return rows.map(r=>({...r,ok:r.cited&&(r.job.t.gold.length?
    byKey.get(key(r.job.t,r.response.text)):r.literal)}));
}
export function summary(rows) {
  const out={};
  for(const arm of arms){
    const group=rows.filter(r=>r.job.method===arm);
    assert.equal(group.length,100);
    const replies=group.map(r=>r.response), calls=group.flatMap(r=>r.job.calls);
    const usage=xs=>({
      calls:xs.length,failures:total(xs,x=>!!x.failure),
      input:total(xs,x=>x.inputTokens??0),cache:total(xs,x=>x.cachedInputTokens??0),
      output:total(xs,x=>x.outputTokens??0),ms:Math.round(total(xs,x=>x.milliseconds))
    });
    const acc={};
    for(const name of ['hits','extra','exact','complete','abstain','cited','literal','ok']) {
      if(!Object.hasOwn(group[0],name))continue;
      acc[name]=total(group,r=>r[name]);
    }
    const answer=usage(replies),judge=usage(calls);
    const byKind={};
    for(const kind of ['direct','paraphrase','multi','absent']){
      const part=group.filter(r=>r.job.t.kind===kind);
      assert.equal(part.length,25);
      byKind[kind]={exact:total(part,r=>r.exact),hits:total(part,r=>r.hits),
        extra:total(part,r=>r.extra),literal:total(part,r=>r.literal),
        ...('ok' in part[0]?{ok:total(part,r=>r.ok)}:{})};
    }
    out[arm]={...acc,byKind,bytes:total(group,r=>Buffer.byteLength(r.job.prompt)),
      over384:total(group,r=>Buffer.byteLength(r.job.prompt)>384),
      bareTokens:total(group,r=>r.bare),answer,judge,inputTotal:answer.input+judge.input};
  }
  return out;
}

// Pair questions directly. Uncertainty is descriptive, resampling whole
// scenes with replacement to preserve the four related tasks in each.
export function compare(rows,baseline,alternative,metric) {
  const index=new Map(rows.filter(r=>r.job.method===baseline).map(r=>[r.job.t.id,r]));
  let wins=0,losses=0;
  const scenes=new Map();
  for(const r of rows.filter(r=>r.job.method===alternative)){
    const t=r.job.t, a=index.get(t.id);
    assert.equal(typeof r[metric],'boolean');
    const diff=Number(r[metric])-Number(a[metric]);
    wins+=Number(diff>0); losses+=Number(diff<0);
    scenes.set(t.scene,(scenes.get(t.scene)??0)+diff);
    index.delete(t.id);
  }
  assert.equal(index.size,0);
  assert.equal(scenes.size,25);
  const ds=[...scenes.values()];
  let state=1234567;
  const sample=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return ds[Math.floor(state/2**32*25)];};
  const sims=Array.from({length:10000},()=>total(ds,sample)).sort((a,b)=>a-b);
  return {baseline,alternative,metric,wins,losses,difference:wins-losses,interval:[sims[249],sims[9749]]};
}
export function report(rows) {
  const metrics='ok' in rows[0]?['exact','literal','ok']:['exact','literal'];
  const pairs=[['top2','coverage'],['bounded','coverage'],['rank4','coverage'],
    ['apple','coveredApple'],['coverage','coveredApple'],['all','coverage']];
  return {methods:summary(rows),paired:pairs.flatMap(([a,b])=>metrics.map(m=>compare(rows,a,b,m)))};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const [split,task]=process.argv.slice(2), rows=await evaluate(split);
  if(task==='blind')console.log(blind(rows).map(({key,...r})=>JSON.stringify(r)).join('\n'));
  else if(task==='rated')console.log(JSON.stringify(report(rate(rows,lines(split+'-ratings.jsonl'))),null,2));
  else console.log(JSON.stringify(report(rows),null,2));
}
