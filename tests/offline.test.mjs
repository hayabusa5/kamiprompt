import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {build} from '../demo/context/build.mjs';
import {room} from '../demo/context/room.js';
import {packContext, planContext, references} from '../src/index.js';

const read=name=>readFileSync(new URL('../demo/context/'+name,import.meta.url),'utf8');
const page=build();
const app=read('app.js');
const data=JSON.parse(read('room.json'));
const brief=room(data);

test('the handoff demo labels every reference exclusion in Japanese and English',()=>{
  const source=readFileSync(new URL('../demo/words.js',import.meta.url),'utf8');
  const words=runInNewContext(source+'\nwords',{}, {timeout:1000});
  for (const [lang,revision,scope] of [['ja','別の版','別の作品'],['en','Different revision','Other project']]){
    const t=words[lang], work=t.workCoast;
    const base={work,version:1,scope:'work',source:'human',recipients:['explore'],topic:'contrast'};
    const notes=[
      {text:t.previousNote,version:0},{work:t.workRail},{source:'model'},
      {recipients:[]},{topic:'other'},{text:' '},{},{},{text:'x'.repeat(500)}
    ].map((patch,id)=>({...base,id,text:t.basics[11],...patch}));
    const result=references({work,version:1,topics:['contrast'],notes},'explore');
    assert.deepEqual(result.hints.map(h=>h.id),[6]);
    const reasons=result.audit.filter(a=>a.reason!=='used').map(a=>a.reason);
    assert.deepEqual(reasons,['revision','scope','source','recipient','topic','empty','duplicate','budget']);
    for(const key of [...reasons,'previousNote'])assert(t[key]?.trim(),lang+' '+key);
    assert.equal(t.revision,revision);
    assert.equal(t.scope,scope);
  }
});

test('the standalone example embeds the sources without loading an external page or model',()=>{
  assert.equal(page,build());
  assert.equal((page.match(/<script>/g)??[]).length,1);
  assert.match(page,/default-src 'none'/);
  assert.doesNotMatch(page,/node:child_process|<iframe\b|(?:src|href)=["'](?:https?:|\/\/)/);
  assert.doesNotMatch(app,/\.innerHTML|localStorage|sessionStorage|XMLHttpRequest|\bfetch\(/);
  for(const source of ['kamiprompt','context','memory','search','budget'])
    assert(page.includes(readFileSync(new URL('../src/'+source+'.js',import.meta.url),'utf8')));
});
test('the packaged synchronous API and the Node library emit the same context in both formats',()=>{
  // Run only our own checked-in factory. No user-provided HTML or code is executed.
  const script=page.split('<script>')[1].split('</script>')[0];
  assert(script.includes(app));
  const factory=script.replace(app,()=> 'globalThis.lib={packContext,planContext,createMemory,room,data};');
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
  for(const format of ['packet','compact'])for(const limit of [0,232,312,410,411,491,512]){
    const options={searchMode:'coverage',searchLimit:4,budget:{unit:'bytes',limit},format};
    const r=lib.planContext({...base,...memory.snapshot()},'guide',options);
    assert.equal(JSON.stringify(r),JSON.stringify(planContext(brief,'guide',options)));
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
