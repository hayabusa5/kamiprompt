import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {build} from '../demo/context/build.mjs';
import {room} from '../demo/context/room.js';
import {packContext} from '../src/index.js';

const read=name=>readFileSync(new URL('../demo/context/'+name,import.meta.url),'utf8');
const page=build();
const app=read('app.js');
const data=JSON.parse(read('room.json'));
const brief=room(data);

test('the standalone example embeds the sources without loading an external page or model',()=>{
  assert.equal(page,build());
  assert.equal((page.match(/<script>/g)??[]).length,1);
  assert.match(page,/default-src 'none'/);
  assert.doesNotMatch(page,/node:child_process|<iframe\b|(?:src|href)=["'](?:https?:|\/\/)/);
  assert.doesNotMatch(app,/\.innerHTML|localStorage|sessionStorage|XMLHttpRequest|\bfetch\(/);
  for(const source of ['kamiprompt','context','memory','search'])
    assert(page.includes(readFileSync(new URL('../src/'+source+'.js',import.meta.url),'utf8')));
});
test('the packaged synchronous API and the Node library emit the same context in both formats',()=>{
  // Run only our own checked-in factory. No user-provided HTML or code is executed.
  const script=page.split('<script>')[1].split('</script>')[0];
  assert(script.includes(app));
  const factory=script.replace(app,()=> 'globalThis.lib={packContext,createMemory,room,data};');
  const sandbox={TextEncoder,structuredClone};
  runInNewContext(factory,sandbox,{timeout:1000});
  const lib=sandbox.lib;
  const {notes,...base}=lib.room(lib.data),memory=lib.createMemory({notes});
  for(const role of ['guide','staff'])for(const maxBytes of [0,96,384,1024])
    for(const opts of [{maxBytes},{maxBytes,searchLimit:4}]) {
      const expected=packContext(brief,role,opts);
      const actual=lib.packContext({...base,...memory.snapshot()},role,opts);
      assert.equal(JSON.stringify(actual),JSON.stringify(expected));
    }
  memory.pause(4);
  assert.equal(JSON.stringify(lib.packContext({...base,...memory.snapshot()},'guide',{searchLimit:4}).packet.references.map(n=>n.id)),'[6]');
  memory.resume(4);
  memory.forget(6);
  assert.equal(JSON.stringify(lib.packContext({...base,...memory.snapshot()},'guide',{searchLimit:4}).packet.references.map(n=>n.id)),'[4]');
});
test('example illustrates an actual lexical mismatch, and preserves the required and adopted fields at zero budget',()=>{
  const d=packContext(brief,'guide',{searchLimit:4});
  assert.deepEqual(d.packet.references.map(n=>n.id),[4,6]);
  assert.deepEqual(d.audit.slice(-5).map(x=>x.reason),['rejected','recipient','expired','scope','revision']);
  assert(!d.prompt.includes('水曜日'));
  const q=packContext({...brief,input:'雨具の貸し出しはあるか'},'guide',{searchLimit:4});
  assert.deepEqual(q.packet.references.map(n=>n.id),[1]);
  const none=packContext(brief,'guide',{maxBytes:0});
  assert.equal(none.packet.references,undefined);
  assert.deepEqual(none.packet.selected,[brief.choices[0]]);
  assert.deepEqual(none.packet.required,brief.required);
});
