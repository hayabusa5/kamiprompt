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

test('current and recorded selectors agree on the 260 stored questions',async()=>{
  const suites=[
    [first,first.readRows('observed.jsonl').slice(0,180),[{}, {mode:'unique'}]],
    [follow,follow.rows('observed.jsonl'),[{maxItems:3}]],
    [last,last.records('observed.jsonl'),[{}, {searchLimit:4}]]
  ];
  let questions=0;
  for (const [suite,records,settings] of suites){
    const votes=new Map(records.map(v=>[v.inputHash,v]));
    assert.equal(votes.size,records.length);
    for(const row of suite.samples){
      const brief=suite.state(row);
      questions++;
      for(const options of settings){
        const {mode,...syncOptions}=options;
        const pack=api=>api.packContext(brief,'explore',syncOptions);
        assert.deepEqual(pack(current),pack(measured),row.id);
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
        assert.deepEqual(await select(current),await select(measured),row.id);
      }
    }
  }
  assert.equal(questions,260);
});
