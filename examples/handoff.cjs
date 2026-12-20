// Run with node examples/handoff.cjs or node examples/handoff.cjs --ja
'use strict';
const assert = require('node:assert/strict');
const kp = require('../src/kamiprompt.js');
const ja = process.argv.includes('--ja');
const [name, goal, input, fixed, yes, no, question, hint, late] = ja
  ? ['灯台','旅立ちを描く','サビで灯りをこちらへ','字幕は一行','紺の灯台','夕暮れの帆船',
    '字幕が読めるか','灯りの通り道は画面の上部に。','帆船に戻すのはどうですか？']
  : ['Lighthouse','Show a departure','Turn the light toward us at the chorus','One line of captions',
    'Navy lighthouse','Sailboat at dusk','Can you read the captions?',
    'Leave room for the beam at the top.','How about bringing back the sailboat?'];

const meta = {topic:'captions', recipients:['explore'], scope:'library'};
let state = kp.start({
  work:name, goal, input,
  required:[{id:'format', key:'caption', value:fixed}],
  choices:[{id:'tower', key:'scene', value:yes}, {id:'boat', key:'scene', value:no}],
  questions:[question], topics:['captions'],
  notes:[{...meta, id:'tested', source:'verified', text:hint},
    {...meta, id:'guess', source:'model', text:late}]
});

// Only the host handles human decisions. The model sees the packet.
state = kp.decide(state, 'adopt', 'tower');
state = kp.decide(state, 'reject', 'boat');
const packet = kp.project(state, 'explore');
console.log(JSON.stringify(packet, null, 2));
assert.deepEqual(packet.references.map(n=>n.id), ['tested']);
assert.deepEqual(packet.selected.map(x=>x.id), ['tower']);

async function ask(send) {
  const {state:pending, ticket} = kp.request(state, 'explore');
  state = pending;
  const text = await send(kp.project(state, 'explore'));
  // Always consult the latest state after await.
  state = kp.receive(state, ticket, text);
}

(async () => {
  // A local stand-in for a delayed answer. No network or keys.
  const inFlight = ask(async () => late);
  state = kp.decide(state, 'seal');
  const confirmed = state;
  await inFlight;
  assert.equal(state, confirmed);
  assert.deepEqual(state.replies, {});
  assert.deepEqual(state.sealed.parts.map(x=>x.value), [fixed, yes]);
  console.log(ja ? '確定した指示書' : 'Confirmed brief');
  console.log(state.sealed.text);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
