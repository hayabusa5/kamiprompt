// Retrieval-only sensitivity checks. An expanded corpus uses source IDs from
// the original scene as labels. Other scenes may also contain plausible facts.
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {digest,lines,trials} from './cases.mjs';
import {role,cat} from './run.mjs';
import {evidence} from './score.mjs';
import kp from '../../src/index.js';

const modes=['bm25','coverage'];
const config=searchMode=>({searchMode,searchLimit:4});
export function summarize(rows,make) {
  const out={hits:0,extra:0,exact:0,complete:0,abstain:0,bytes:0,tooLarge:0};
  for(const t of rows){
    const r=make(t.brief);
    const ids=r.ok?(JSON.parse(r.prompt).references??[]).map(n=>n.id):[];
    if(r.ok) {
      assert.deepEqual(JSON.parse(r.prompt).required,t.brief.required);
      out.bytes+=Buffer.byteLength(r.prompt);
      assert(r.usage.used+r.usage.reserve<=r.usage.limit);
    }else{
      assert(!('prompt' in r));
      out.tooLarge++;
      // No packet was sent. This cannot count as a successful abstention.
      continue;
    }
    const v=evidence(t,ids);
    for(const [k,x] of Object.entries(v))out[k]+=Number(x);
  }
  return out;
}

export function stress(split) {
  const rows=trials(split), out={};
  const pools=new Map(rows.map(t=>[t.scene,t.brief.notes]));
  const all=Array.from(pools.values()).flat().map(n=>[digest(n.text),n])
    .sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,n])=>n);
  const reverse=rows.map(t=>({...t,brief:{...t.brief,notes:[...t.brief.notes].reverse()}}));
  const mixed=rows.map(t=>{
    const gold=[];
    const notes=all.map((n,i)=>{
      if(n.work===t.scene&&t.gold.includes(n.id))gold.push(i+1);
      return {...n,work:'mixed',id:i+1};
    });
    assert.equal(gold.length,t.gold.length);
    return {...t,gold,brief:{...t.brief,work:'mixed',notes}};
  });
  for(const m of modes) {
    const bytes=limit=>b=>kp.planContext(b,role,{...config(m),budget:{unit:'bytes',limit}});
    out[m]={
      ...Object.fromEntries([256,320,384,512].map(n=>['limit'+n,summarize(rows,bytes(n))])),
      reverse:summarize(reverse,bytes(384)),mixed200:summarize(mixed,bytes(384))
    };
  }
  return out;
}

// Offline token-count replay. Enumerate all subsequences of a shortlist
// (at most 16 per method) and let Apple count each complete wire string once.
export function strings(split){
  const set=new Set();
  for(const {brief:b} of trials(split)){
    for(const m of modes){
      const r=kp.packContext(b,role,{...config(m),maxBytes:8192});
      const {references=[],...core}=JSON.parse(r.prompt);
      for(let mask=0;mask<2**references.length;mask++){
        const refs=references.filter((_,i)=>mask&(1<<i));
        set.add(JSON.stringify(refs.length?{...core,references:refs}:core));
      }
    }
  }
  return [...set];
}
export function metered(split){
  const prompts=strings(split), counts=lines(split+'-meters.jsonl'), map=new Map();
  assert.equal(counts.length,prompts.length);
  for(const [i,p] of prompts.entries()){
    const sample=counts[i];
    assert.equal(digest(p),sample.inputHash);
    assert(Number.isSafeInteger(sample.tokens)&&sample.tokens>=0);
    map.set(p,sample.tokens);
  }
  const data=trials(split), out={};
  for(const m of modes){
    out[m]={};
    for(const limit of [64,96,128,160]){
      const countTokens=p=>map.get(p);
      const budget={unit:'tokens',limit,reserve:8,countTokens};
      let total=0;
      out[m][limit]=summarize(data,b=>{
        const r=kp.planContext(b,role,{...config(m),maxBytes:8192,budget});
        if(r.ok){
          assert.equal(r.usage.used,map.get(r.prompt));
          total+=r.usage.used;
        }else assert.equal(r.usage.shortfall,r.usage.base+8-limit);
        return r;
      });
      out[m][limit].tokens=total;
    }
  }
  return {strings:prompts.length,out};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [split,task]=process.argv.slice(2);
  if(task==='strings')process.stdout.write(cat(strings(split)));
  else console.log(JSON.stringify(task==='metered'?metered(split):stress(split),null,2));
}
