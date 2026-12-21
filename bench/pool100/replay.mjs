import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {samples,role,sha,input,readRows} from '../context100/plan.mjs';
import {checkedUsage} from '../context100/records.mjs';
import {locked,query,pool,limits,get,eligible} from './plan.mjs';
import api from '../baseline/context.js';

const ids=r=>(r.packet.references??[]).map(n=>n.id);
export async function replayPool() {
  const {jobs,groups}=await locked();
  const obs=get('observed.jsonl').trimEnd().split('\n').map(JSON.parse);
  assert.equal(obs.length,jobs.length);
  for(const [i,j] of jobs.entries()) {
    checkedUsage(obs[i],j.body,i+1);
    if(!obs[i].failure) assert.equal(typeof obs[i].useful,'boolean');
  }
  const key=readRows('gold.jsonl'),methods={};
  function count(name,record,expected,result,rank=[],votes=[]) {
    const picked=ids(result);
    assert(picked.every(id=>eligible(pool[id-1])));
    assert(result.referenceBytes<=384);
    assert.equal(result.audit.length,200);
    assert(result.audit.every(a=>a.reason));
    const stats=methods[name]??={exact:0,inPool:0,hit:0,skip:0,extra:0,contaminated:0,
      calls:0,input:0,output:0,ms:0,failures:0,lost:[],falsePositive:[]};
    if(expected && rank.includes(expected)) stats.inPool++;
    if(expected && picked.includes(expected)) stats.hit++;
    if(!expected && !picked.length && !votes.some(v=>v.failure)) stats.skip++;
    const extra=picked.filter(id=>id!==expected).length;
    stats.extra+=extra;
    if(extra) stats.contaminated++;
    if(!extra&&(!expected||picked.includes(expected))&&!votes.some(v=>v.failure)) stats.exact++;
    if(expected&&!picked.includes(expected)) stats.lost.push(record.id);
    if(!expected&&picked.length) stats.falsePositive.push(record.id);
    for (const v of votes) {
      stats.calls++;
      stats.input+=v.inputTokens??0;
      stats.output+=v.outputTokens??0;
      stats.ms+=v.milliseconds;
      if(v.failure) stats.failures++;
    }
  }
  for(const [i,row] of samples.entries()) {
    assert.equal(key[i].id,row.id);
    const s=query(row);
    const gold=key[i].gold;
    const expected=gold?pool.find(n=>n.text===row.notes[gold-1]).id:null;
    if(expected) assert(eligible(pool[expected-1]));
    count('stored',row,expected,api.packContext(s,role),pool.filter(eligible).map(n=>n.id));
    for(const searchLimit of limits) {
      const top=groups[i].slice(0,searchLimit);
      const rank=top.map(j=>j.id);
      const local=api.packContext(s,role,{searchLimit});
      assert(ids(local).every(id=>rank.includes(id)));
      count('rank'+searchLimit,row,expected,local,rank);
      const votes=[];
      const out=await api.selectContext(()=>s,role,({request,memo})=>{
        const job=top[votes.length],response=obs[job.index];
        assert.equal(sha(input(request,memo)),response.inputHash);
        votes.push(response);
        if(response.failure) throw Error('Invalid vote');
        return response.useful;
      },{searchLimit,mode:'all'});
      const failed=top.findIndex(j=>!!obs[j.index].failure);
      assert.equal(votes.length,failed===-1?top.length:failed+1);
      assert.equal(out.reason==='unavailable',failed!==-1);
      assert(ids(out).every(id=>top.some(j=>j.id===id&&obs[j.index].useful===true)));
      count('apple'+searchLimit,row,expected,out,rank,votes);
    }
  }
  for(const m of Object.values(methods)) m.ms=+m.ms.toFixed(2);
  return {questions:100,memos:200,eligible:pool.filter(eligible).length,calls:jobs.length,methods};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(JSON.stringify(await replayPool(),null,2));
