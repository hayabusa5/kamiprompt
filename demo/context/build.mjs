// No bundler or model is needed. Package only the local synchronous operations.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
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
    moduleSource('./context.js','../../src/context.js'),
    moduleSource('./memory.js','../../src/memory.js'),
    moduleSource('./room.js','./room.js'),
    'const {packContext}=modules["./context.js"],{createMemory}=modules["./memory.js"];',
    'const {note,room}=modules["./room.js"];',
    'const data='+JSON.stringify(JSON.parse(read('./room.json')))+';',
    read('./app.js'),
    '})();'
  ].join('\n');
  return read('./page.html').replace('/* style */',()=>read('./style.css'))
    .replace('/* script */',()=>js.replace(/<\/script/gi,'<\\/script'));
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  process.stdout.write(build());
