// Keep the historical control and the measured selector independent from src/.
// This module runs before the replay scripts in both verification and reports.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url));
const hash=path=>createHash('sha256').update(read(path)).digest('hex');
const protocol=JSON.parse(read('validation100/protocol-lock.json'));
for (const name of ['kamiprompt.js','context.js','search.js']) {
  assert.equal(hash('baseline/'+name),protocol['src/'+name],'Changed recorded source: '+name);
}
const scripts=[
  'context100/plan.mjs','context100/explore.mjs','context60/fixture.mjs','context60/replay.mjs',
  'answers60/plan.mjs','validation100/plan.mjs','pool100/plan.mjs','pool100/replay.mjs',
  'joint/plan.mjs','joint/score.mjs','runtime.mjs'
];
const replay=JSON.parse(read('validation100/replay-lock.json'));
assert.deepEqual(Object.keys(replay).sort(),scripts.map(f=>'bench/'+f).sort(),'Replay file list changed');
for(const file of scripts){
  assert.equal(hash(file),replay['bench/'+file],'Changed replay script: '+file);
}
