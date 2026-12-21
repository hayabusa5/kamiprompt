// Historical replay itself never imports src/. Compare the current selector
// separately, using the same synthetic inputs and recorded per-memo decisions.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../bench/replay-sources.mjs';
import measured from '../bench/baseline/context.js';
import current from '../src/index.js';
import * as first from '../bench/context100/plan.mjs';
import * as follow from '../bench/context60/fixture.mjs';
import * as last from '../bench/validation100/plan.mjs';

// Release 0.2.2 only changes the audit label for other revisions. Derive the
// exact exceptions from fixture annotations, independently of both selectors.
function revisionIds(suite,row) {
  if(suite===first && /^old[12]$/.test(row.gate)) return [Number(row.gate.at(-1))];
  if(suite===last) return row.notes.flatMap((note,i)=>note.gate==='old'?[i+1]:[]);
  return [];
}
function expected(recorded,ids) {
  const audit=recorded.audit.map(entry=>{
    if(!ids.includes(entry.id)) return entry;
    assert.equal(entry.reason,'scope');
    return {...entry,reason:'revision'};
  });
  assert.equal(audit.filter(e=>e.reason==='revision').length,ids.length);
  return {...recorded,audit};
}

test('all 260 recorded selections are preserved with only the specified revision labels changed',async()=>{
  const suites=[
    [first,first.readRows('observed.jsonl').slice(0,180),[{}, {mode:'unique'}]],
    [follow,follow.rows('observed.jsonl'),[{maxItems:3}]],
    [last,last.records('observed.jsonl'),[{}, {searchLimit:4}]]
  ];
  let questions=0,relabelled=0;
  for (const [suite,records,settings] of suites){
    const votes=new Map(records.map(v=>[v.inputHash,v]));
    assert.equal(votes.size,records.length);
    for(const row of suite.samples){
      const brief=suite.state(row);
      const ids=revisionIds(suite,row);
      relabelled+=ids.length;
      questions++;
      for(const options of settings){
        const {mode,...syncOptions}=options;
        const pack=api=>api.packContext(brief,'explore',syncOptions);
        assert.deepEqual(pack(current),expected(pack(measured),ids),row.id);
        async function select(api){
          const calls=[];
          const result=await api.selectContext(()=>brief,'explore',({request,memo})=>{
            const key=first.sha(first.input(request,memo));
            calls.push(key);
            const vote=votes.get(key);
            if (!vote || vote.failure) throw Error('Recorded failure or missing vote');
            return vote.useful;
          },options);
          for (const key of calls) assert(votes.has(key),row.id+' missing vote');
          return {calls,result};
        }
        const recorded=await select(measured);
        assert.deepEqual(await select(current),{calls:recorded.calls,result:expected(recorded.result,ids)},row.id);
      }
    }
  }
  assert.equal(questions,260);
  assert.equal(relabelled,36);
});
