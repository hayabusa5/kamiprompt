import assert from 'node:assert/strict';
import {packContext,selectContext} from '../src/context.js';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const here=dirname(fileURLToPath(import.meta.url));
const lean=process.env.LEAN||'lean';
const temp=mkdtempSync(join(tmpdir(),'kamiprompt-context-'));
const exec=(...args)=>execFileSync(lean,['-DwarningAsError=true',...args],{
  encoding:'utf8',cwd:here,maxBuffer:8*1024*1024,env:{...process.env,LEAN_PATH:[temp,here].join(delimiter)}
});
let output;
try {
  exec('-o',join(temp,'Context.olean'),'Context.lean');
  output=exec('--run','ContextCases.lean');
} finally {
  rmSync(temp,{recursive:true,force:true});
}
const definitions=readFileSync(join(here,'Context.lean'),'utf8');
const expected=new Set([...definitions.matchAll(/^theorem (\w+) /gm)].map(m=>m[1]));
const allowed=new Set(['propext','Classical.choice','Quot.sound']);
const texts=['ascii','引用符 " と\\','日本語','😀😀😀','tail','a\nb','これは長い日本語の候補です'];
const brief=ids=>({work:'cross-check',version:1,input:'依頼',topics:['話題'],
  required:[{id:42,key:'制約',value:'必ず残す'}],
  notes:ids.map(id=>({id,text:texts[id-1],source:'human',scope:'work',work:'cross-check',version:1,
    topic:'話題',recipients:['explore'],referenceStatus:'verified',localPermission:true,
    expired:false,decisionStatus:'uncommitted'}))});
const checked=new Set(), votes=new Set();
let proofs=0;
for (const line of output.trim().split('\n')) {
  const proof=/^'(?:KamiPromptContext\.)?(\w+)' (?:depends on axioms: \[(.*?)\]|does not depend on any axioms)$/.exec(line);
  if (proof) {
    assert(expected.delete(proof[1]),line);
    if (proof[2]) for (const axiom of proof[2].split(', ')) assert(allowed.has(axiom),line);
    proofs++;
  } else if (line.startsWith('pack ')) {
    const [ids,maxItems,maxBytes,keep,bytes]=JSON.parse(line.slice(5));
    checked.add([ids,maxItems,maxBytes].join('/'));
    const s=brief(ids);
    const r=packContext(s,'explore',{maxItems,maxBytes});
    assert.deepEqual(r.packet.required,s.required);
    assert.deepEqual((r.packet.references??[]).map(x=>x.id),keep,line);
    assert.equal(r.referenceBytes,bytes,line);
    const again=packContext(brief(keep),'explore',{maxItems,maxBytes});
    assert.deepEqual(again.packet,r.packet,line);
    // Reuse the selected prefix, then feed the original suffix in order.
    const cut=3;
    const prefix=packContext(brief(ids.slice(0,cut)),'explore',{maxItems,maxBytes});
    const carried=(prefix.packet.references??[]).map(n=>n.id);
    const joined=packContext(brief([...carried,...ids.slice(cut)]),'explore',{maxItems,maxBytes});
    assert.deepEqual(joined.packet,r.packet,line);
    assert.equal(r.referenceBytes,r.packet.references?Buffer.byteLength(JSON.stringify(r.packet.references)):0);
  } else if (line.startsWith('votes ')) {
    const [values,one,many]=JSON.parse(line.slice(6));
    votes.add(values.join(''));
    const s=brief([1,2,3]);
    for(const [mode,keep] of [['unique',one],['all',many]]) {
      const r=await selectContext(()=>s,'explore',({memo})=>{
        const v=values[texts.indexOf(memo)];
        if (v===2) throw Error('unavailable');
        return v===1;
      },{mode});
      assert.deepEqual((r.packet.references??[]).map(x=>x.id),keep,line);
      assert.equal(r.reason==='unavailable',values.includes(2));
    }
  } else assert.fail('Unexpected Lean output: '+line);
}
assert.deepEqual([...expected],[]);
assert.equal(proofs,32);
assert.equal(checked.size,2*8*401);
assert.equal(votes.size,27);
console.log('Lean 追加'+proofs+'定理の公理を確認。選択と配列予算 '+checked.size+'件、判定 '+(votes.size*2)+'件がJavaScriptと一致');
