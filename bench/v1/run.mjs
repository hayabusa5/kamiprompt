import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {digest,lines,trials} from './cases.mjs';
import kp from '../../src/index.js';

// Compare old public API settings with isolated changes, then optional judges.
export const arms=['default','rank4','top2','bounded','coverage','all','apple','coveredApple'];
export const formats={default:'packet',rank4:'compact',top2:'compact',bounded:'compact',
  coverage:'compact',all:'compact',apple:'compact',coveredApple:'compact'};
export const input=({request,memo})=>JSON.stringify({request,memos:[memo]});
export const judgeLines=data=>data.flatMap(({brief})=>brief.notes.map(n=>input({request:brief.input,memo:n.text})));
export const cat=rows=>rows.map(r=>r+'\n').join('');

export function usage(rec,line,sequence) {
  assert.equal(rec.sequence,sequence);
  assert.equal(rec.inputHash,digest(line));
  assert(Number.isFinite(rec.milliseconds)&&rec.milliseconds>=0);
  if(rec.failure!==undefined) {
    assert(typeof rec.failure==='string'&&rec.failure.length);
    for(const k of ['evidence','useful','text'])assert.equal(rec[k],undefined);
  } else {
    for(const k of ['inputTokens','cachedInputTokens','outputTokens'])
      assert(Number.isSafeInteger(rec[k])&&rec[k]>=0);
    assert(rec.inputTokens>=rec.cachedInputTokens);
  }
}
function votes(data,observed) {
  const jobs=judgeLines(data), map=new Map();
  assert.equal(jobs.length,observed.length);
  for(const [i,line] of jobs.entries()){
    const v=observed[i];
    usage(v,line,i+1);
    if(!v.failure)assert.equal(typeof v.useful,'boolean');
    const {request,memos}=JSON.parse(line);
    assert.equal(v.prompt,'依頼　'+JSON.stringify(request)+'\n参考メモ　'+JSON.stringify(memos[0])+
      '\nこの依頼のために、このメモを直接使えますか？');
    assert(!map.has(line));
    map.set(line,v);
  }
  return map;
}

export const base={budget:{unit:'bytes',limit:384},searchLimit:4};
export const cover={...base,searchMode:'coverage'};
export const role='explore';
export function deterministic(brief,api=kp) {
  return {
    default:api.packContext(brief,role),
    rank4:api.packContext(brief,role,{searchLimit:4}),
    top2:api.packContext(brief,role,{searchLimit:2}),
    bounded:kp.planContext(brief,role,base),
    coverage:kp.planContext(brief,role,cover),
    all:api.packContext(brief,role,{maxBytes:8192})
  };
}
export async function plan(split,api=kp) {
  const data=trials(split), observed=votes(data,lines(split+'-votes.jsonl')), jobs=[];
  for(const [i,t] of data.entries()){
    const {brief}=t, results=deterministic(brief,api), cost={};
    for(const method of ['apple','coveredApple']){
      const calls=cost[method]=[];
      const judge=arg=>{
        const v=observed.get(input(arg));
        calls.push(v);
        if(v.failure)throw Error('Recorded failure');
        return v.useful;
      };
      results[method]=method==='apple'?await api.selectContext(()=>brief,role,judge):
        await kp.selectPlan(()=>brief,role,judge,cover);
      assert.equal(results[method].judged,calls.length);
      assert(['selected','none','unavailable'].includes(results[method].reason));
    }
    for(let p=0;p<arms.length;p++){
      const method=arms[(i+p)%arms.length], r=results[method];
      const prompt=formats[method]==='packet'?JSON.stringify(r.packet):r.prompt;
      const actual=JSON.parse(prompt);
      assert.equal(actual.input,brief.input);
      assert.deepEqual(actual.required,brief.required);
      if(['coverage','bounded','coveredApple'].includes(method)) {
        assert.equal(r.ok,true);
        assert.equal(kp.bytes(prompt),r.usage.used);
        assert(kp.bytes(prompt)<=384);
      }
      const ids=(actual.references??[]).map(x=>x.id);
      assert.equal(new Set(ids).size,ids.length);
      for(const ref of actual.references??[]) {
        const {id,source,text}=brief.notes[ref.id-1];
        assert.deepEqual(ref,{id,source,text});
      }
      assert.equal(cost[method]?.length??0,r.judged);
      jobs.push({t,method,prompt,ids,reason:r.reason,calls:cost[method]??[]});
    }
  }
  return jobs;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const [split,kind]=process.argv.slice(2);
  assert(['dev','holdout'].includes(split)&&['votes','answers'].includes(kind));
  process.stdout.write(cat(kind==='votes'?judgeLines(trials(split)):(await plan(split)).map(x=>x.prompt)));
}
