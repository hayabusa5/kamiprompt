// No bundler or model is needed. Package only the local synchronous operations.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import example from '../../examples/sources.cjs';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
// This second exercise has fixed text. Compute all permission combinations
// with the real Node planner. Store only the transitions over the byte slider.
export function sourceExample(){
  const {catalog,request,makePlan}=example;
  const cases=[];
  for(let mask=0;mask<8;mask++){
    const paused=catalog.filter((_,i)=>!(mask&(1<<i))).map(n=>n.id);
    const levels=[];
    let last;
    for(let limit=90;limit<=400;limit++){
      const p=makePlan({limit,paused});
      const value=p.status==='ready'?
        {status:p.status,used:p.usage.used,ids:p.sourceIds,prompt:p.prompt}:
        {status:p.status,missing:p.missing,reason:p.reason};
      const key=JSON.stringify(value);
      if(key!==last)levels.push({limit,...value});
      last=key;
    }
    cases.push(levels);
  }
  return {catalog,request,cases};
}
function moduleSource(id,path) {
  return 'modules['+JSON.stringify(id)+']=load(function(module,require){\n'+read(path)+'\n});\n';
}
export function build() {
  // selectContext is not exposed. A future dependency on the Node-only
  // equality test from packContext must fail rather than use a weak substitute.
  const js=[
    "'use strict';\n(()=>{",
    'const modules=Object.create(null);',
    'modules["node:util"]={isDeepStrictEqual(){throw new Error("Only synchronous packing is enabled");}};',
    'function load(factory){const m={exports:{}};factory(m,id=>modules[id]);return m.exports;}',
    moduleSource('./kamiprompt.js','../../src/kamiprompt.js'),
    moduleSource('./search.js','../../src/search.js'),
    moduleSource('./budget.js','../../src/budget.js'),
    moduleSource('./context.js','../../src/context.js'),
    moduleSource('./memory.js','../../src/memory.js'),
    moduleSource('./room.js','./room.js'),
    'const {packContext,planContext}=modules["./context.js"],{createMemory}=modules["./memory.js"];',
    'const {note,room}=modules["./room.js"];',
    'const data='+JSON.stringify(JSON.parse(read('./room.json')))+';',
    'const sources='+JSON.stringify(sourceExample())+';',
    read('./app.js'),
    '})();'
  ].join('\n');
  return read('./page.html').replace('/* style */',()=>read('./style.css'))
    .replace('/* script */',()=>js.replace(/<\/script/gi,'<\\/script'));
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  process.stdout.write(build());
