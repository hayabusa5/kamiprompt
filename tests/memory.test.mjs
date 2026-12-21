import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const {createMemory}=createRequire(import.meta.url)('../src/memory.js');

test('apply atomically applies put, pause, resume and forget once', () => {
  const memory=createMemory({notes:[{id:'a',text:'old'}]});
  assert.deepEqual(memory.apply(0,[
    {op:'put',note:{id:'b',text:'new'}}, {op:'pause',id:'a'},
    {op:'resume',id:'a'}, {op:'forget',id:'b'}
  ]),{applied:true,revision:1});
  assert.deepEqual(memory.snapshot(),{revision:1,notes:[{id:'a',text:'old'}],blocked:[]});
});

test('put replaces a note but preserves its paused state', () => {
  const memory=createMemory({notes:[{id:1,text:'old'}],blocked:[1]});
  assert.deepEqual(memory.apply(0,[{op:'put',note:{id:1,text:'new'}}]),{applied:true,revision:1});
  assert.deepEqual(memory.snapshot(),{revision:1,notes:[{id:1,text:'new'}],blocked:[1]});
});

test('stale revision has no side effects and does not validate operations', () => {
  const memory=createMemory({notes:[{id:'a',text:'old'}],revision:3});
  assert.deepEqual(memory.apply(2,[{get op(){throw Error('not read');}}]),{applied:false,revision:3});
  assert.deepEqual(memory.apply(2,[{op:'put',note:{id:'a',text:'new'}}]),{applied:false,revision:3});
  assert.deepEqual(memory.snapshot(),{revision:3,notes:[{id:'a',text:'old'}],blocked:[]});
});

test('staged changes cannot overwrite a newer revision, even during input capture',()=>{
  const memory=createMemory({notes:[{id:'a',text:'old'}]});
  const note={id:'a',get text(){memory.put({id:'b',text:'other'});return 'new';}};
  assert.deepEqual(memory.apply(0,[{op:'put',note}]),{applied:false,revision:1});
  assert.deepEqual(memory.snapshot().notes,[{id:'a',text:'old'},{id:'b',text:'other'}]);
  let reads=0;
  memory.apply(1,[{get op(){return ++reads===1?'pause':'forget';},id:'a'}]);
  assert.deepEqual(memory.snapshot().blocked,['a']);
  assert.equal(reads,1);
  assert.throws(()=>memory.apply(2,[Object.create({op:'forget',id:'b'})]),TypeError);
  assert.equal(memory.size,2);
});

test('invalid batch leaves memory unchanged', () => {
  const memory=createMemory({notes:[{id:'a',text:'old'}],blocked:['a'],revision:4});
  const before=memory.snapshot();
  assert.throws(()=>memory.apply(4,[{op:'put',note:{id:'b',text:'new'}},{op:'resume',id:'a'},{op:'resume',id:'a'}]),RangeError);
  assert.deepEqual(memory.snapshot(),before);
  assert.throws(()=>memory.apply(4,Array(1)),TypeError);
  assert.deepEqual(memory.snapshot(),before);
});

test('rejects empty, sparse, malformed and impossible operations', () => {
  const memory=createMemory({notes:[{id:'a',text:'x'}]});
  for (const changes of [[], [,], [{op:'nope',id:'a'}], [{op:'pause',id:'missing'}], [{op:'resume',id:'a'}], [{op:'forget',id:'missing'}]])
    assert.throws(()=>memory.apply(0,changes));
  assert.deepEqual(memory.snapshot(),{revision:0,notes:[{id:'a',text:'x'}],blocked:[]});
});

test('input and snapshot mutation do not mutate memory', () => {
  const note={id:'a',text:'x',meta:{n:1}};
  const memory=createMemory();
  memory.apply(0,[{op:'put',note}]);
  note.meta.n=9;
  const snapshot=memory.snapshot(); snapshot.notes[0].meta.n=7; snapshot.blocked.push('a');
  assert.deepEqual(memory.snapshot(),{revision:1,notes:[{id:'a',text:'x',meta:{n:1}}],blocked:[]});
});

test('revision exhaustion is atomic', () => {
  const max=Number.MAX_SAFE_INTEGER;
  const memory=createMemory({notes:[{id:'a',text:'x'}],revision:max});
  assert.throws(()=>memory.apply(max,[{op:'put',note:{id:'b',text:'y'}}]),RangeError);
  assert.deepEqual(memory.snapshot(),{revision:max,notes:[{id:'a',text:'x'}],blocked:[]});
});
