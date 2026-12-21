import assert from 'node:assert/strict';
import {packContext,selectContext,planContext} from '../src/context.js';
import {requireSources,planSources} from '../src/index.js';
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
const expected=new Set([...definitions.matchAll(/^theorem ([\w?]+)(?: |$)/gm)].map(m=>m[1]));
const allowed=new Set(['propext','Classical.choice','Quot.sound']);
const texts=['ascii','引用符 " と\\','日本語','😀😀😀','tail','a\nb','これは長い日本語の候補です'];
const brief=ids=>({work:'cross-check',version:1,input:'依頼',topics:['話題'],
  required:[{id:42,key:'制約',value:'必ず残す'}],
  notes:ids.map(id=>({id,text:texts[id-1],source:'human',scope:'work',work:'cross-check',version:1,
    topic:'話題',recipients:['explore'],referenceStatus:'verified',localPermission:true,
    expired:false,decisionStatus:'uncommitted'}))});
const checked=new Set(), votes=new Set(), plans=new Set();
const sourceCases=new Set(),sourcePlans=new Map();
let sourceReady=0,sourceReplied=0;
let maskCases=0;
const grids=new Set();
let gridReady=0;
const gridBrief={work:'source-grid-check',input:'三つの候補を比較する',required:[],topics:['intake'],notes:[
  {id:1,text:'候補一',source:'human',scope:'library',topic:'intake',recipients:['guide'],referenceStatus:'verified',localPermission:true,expired:false,decisionStatus:'uncommitted'},
  {id:2,text:'候補二',source:'human',scope:'library',topic:'intake',recipients:['guide'],referenceStatus:'verified',localPermission:true,expired:false,decisionStatus:'uncommitted'},
  {id:3,text:'候補三',source:'human',scope:'library',topic:'intake',recipients:['guide'],referenceStatus:'verified',localPermission:true,expired:false,decisionStatus:'uncommitted'}
]};
const gridIdsFromMask=mask=>[1,2,3].filter(id=>mask&(1<<(id-1)));
const uncapped=new Map();
let capped=0, saturated=0;
let proofs=0;
for (const line of output.replace(/\n[ \t]+/g,' ').trim().split('\n')) {
  const proof=/^'(?:KamiPromptContext\.)?([\w?]+)' (?:depends on axioms: \[(.*?)\]|does not depend on any axioms)$/.exec(line);
  if (proof) {
    assert(expected.delete(proof[1]),line);
    if (proof[2]) for (const axiom of proof[2].split(', ')) assert(allowed.has(axiom),line);
    proofs++;
  } else if (line.startsWith('source-mask ')) {
    const m=/^source-mask \[\(some (\d+)\),(\d+)\]$/.exec(line);
    assert(m,line);
    const leanMask=Number(m[1]), leanCost=Number(m[2]);
    const groups=[3,6,5], costs=[0,9,8,7,6,2,4,99], limit=10;
    const covered=mask=>groups.every(group=>(mask&group)!==0);
    const irredundant=mask=>{
      if(!covered(mask))return false;
      let necessary=0;
      for(const group of groups){
        const hit=mask&group;
        if((hit&(hit-1))===0)necessary|=hit;
      }
      return necessary===mask;
    };
    let best;
    for(let mask=0;mask<8;mask++) if(irredundant(mask)&&costs[mask]<=limit){
      if(best===undefined||costs[mask]<costs[best])best=mask;
    }
    assert.equal(best,leanMask,line);
    assert.equal(costs[best],leanCost,line);
    maskCases++;
  } else if (line.startsWith('source-grid ')) {
    const [left,right,table,limit,maxItems,leanMask,leanCost]=JSON.parse(line.slice(12));
    assert(Number.isInteger(left)&&left>=1&&left<=7&&Number.isInteger(right)&&right>=1&&right<=7&&[0,1].includes(table),line);
    assert([2,4,9].includes(limit)&&[1,2].includes(maxItems),line);
    const key=[left,right,table,limit,maxItems].join('/');
    assert(!grids.has(key),'Duplicate Lean case: '+line);
    grids.add(key);
    const tables=[[0,5,2,8,4,1,7,9],[0,3,9,2,8,6,1,7]];
    const tableCosts=tables[table];
    const countTokens=prompt=>{
      const refs=JSON.parse(prompt).references??[];
      const mask=refs.reduce((bits,ref)=>bits|(1<<(ref.id-1)),0);
      return tableCosts[mask];
    };
    const result=planSources(gridBrief,'guide',
      [gridIdsFromMask(left),gridIdsFromMask(right)],
      {maxItems,maxBytes:4096,budget:{unit:'tokens',limit:limit+12,reserve:12,countTokens}});
    if(leanMask===999){
      assert.deepEqual(result,{status:'blocked',reason:'noFit'},line);
    }else{
      // Costs are distinct for all eight subsets in both tables.
      assert.equal(result.status,'ready',line);
      assert.deepEqual(result.sourceIds,gridIdsFromMask(leanMask),line);
      assert.equal(result.usage.used,leanCost,line);
      assert.equal(countTokens(result.prompt),leanCost,line);
      assert.equal(result.check({text:'ok',evidence:result.sourceIds}).status,'cited',line);
      gridReady++;
    }
  } else if(line.startsWith('sources ')){
    const [groups,sent,cited,pre,post]=JSON.parse(line.slice(8));
    sourceCases.add(JSON.stringify([groups,sent,cited]));
    const key=sent.join('/');
    if(!sourcePlans.has(key)){
      const p=planContext(brief(sent),'explore',{maxBytes:8192,budget:{unit:'bytes',limit:4096}});
      assert(p.ok);
      assert.deepEqual((JSON.parse(p.prompt).references??[]).map(x=>x.id),sent);
      sourcePlans.set(key,p);
    }
    const guard=requireSources(sourcePlans.get(key),groups);
    if(pre.length){
      assert.deepEqual(guard,{status:'missing',missing:pre},line);
      for(const i of pre)assert(post.includes(i),line);
    }else{
      assert.equal(guard.status,'ready',line);
      sourceReady++;
      const result=guard.check({text:'ok',evidence:cited});
      if(!cited.length){
        assert.equal(post.length,groups.length);
        assert.deepEqual(result,{status:'abstain'},line);
      }else{
        sourceReplied++;
        assert.deepEqual(result,post.length?{status:'missing',missing:post}:
          {status:'cited',text:'ok',evidence:cited},line);
      }
    }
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
  } else if (line.startsWith('plan ')) {
    const [ids,maxItems,synthetic,limit,reserve,ok,keep,cost]=JSON.parse(line.slice(5));
    plans.add([ids,maxItems,synthetic,limit,reserve].join('/'));
    const countTokens=s=>Buffer.byteLength(s)*7%113;
    const budget=synthetic?{unit:'tokens',limit,reserve,countTokens}:{unit:'bytes',limit,reserve};
    const s=brief(ids);
    const r=planContext(s,'explore',{maxItems,maxBytes:8192,budget});
    assert.equal(r.ok,ok,line);
    if(ok){
      const p=JSON.parse(r.prompt);
      assert.deepEqual(p.required,s.required,line);
      assert.deepEqual((p.references??[]).map(x=>x.id),keep,line);
      assert.equal(r.usage.used,synthetic?countTokens(r.prompt):Buffer.byteLength(r.prompt),line);
      assert.equal(r.usage.used+reserve,cost,line);
      assert.equal(r.usage.remaining,limit-cost,line);
      // maxItems only: a lower count takes a prefix even with a nonmonotone
      // cost. Restrict the comparison to a fixed, pre-ranked eligible stream.
      const key=JSON.stringify([ids,synthetic,limit,reserve]);
      if(!uncapped.has(key)){
        const whole=planContext(s,'explore',{maxItems:ids.length,maxBytes:8192,budget});
        uncapped.set(key,(JSON.parse(whole.prompt).references??[]).map(n=>n.id));
      }
      assert.deepEqual(keep,uncapped.get(key).slice(0,maxItems),line);
      capped++;
      if(keep.length===maxItems){
        const cut=maxItems?ids.indexOf(keep.at(-1))+1:0;
        const front=planContext(brief(ids.slice(0,cut)),'explore',{maxItems,maxBytes:8192,budget});
        assert.equal(front.prompt,r.prompt,line);
        assert.deepEqual(front.usage,r.usage,line);
        saturated++;
      }
      // Only after the ranking is fixed. Re-running retrieval would change DF.
      if(maxItems===5 && reserve===11){
        const rerun=xs=>planContext(brief(xs),'explore',{maxItems,maxBytes:8192,budget});
        const a=rerun(ids.slice(0,3));
        const front=(JSON.parse(a.prompt).references??[]).map(x=>x.id);
        assert.equal(rerun([...front,...ids.slice(3)]).prompt,r.prompt,line);
        assert.equal(rerun(keep).prompt,r.prompt,line);
      }
    }else{
      assert(!('prompt' in r),line);
      assert.equal(r.reason,'requiredTooLarge',line);
      assert.equal(r.usage.base+reserve,cost,line);
      assert.equal(r.usage.shortfall,cost-limit,line);
    }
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
assert.equal(proofs,75);
assert.equal(maskCases,1);
assert.equal(grids.size,7*7*2*3*2);
assert.equal(gridReady,330);
assert.equal(sourceCases.size,(8+8**2+8**3)*3**3);
assert.equal(sourcePlans.size,8);
assert.equal(checked.size,2*8*401);
assert.equal(votes.size,27);
assert.equal(plans.size,2*8*2*(513+114));
assert(capped>0&&saturated>0);
// KamiPrompt 1.0 source requirements: alternatives are per group, while a
// single sent ID may cover multiple groups. Verify the finite API boundary in
// addition to the abstract monotonicity/minimality theorems above.
const sourcePlan=planContext(brief([1,2,3]),'explore',{
  maxItems:3,maxBytes:8192,budget:{unit:'bytes',limit:4096}
});
assert.equal(sourcePlan.ok,true);
const sourceRefs=(JSON.parse(sourcePlan.prompt).references??[]).map(x=>x.id);
assert(sourceRefs.length>=2);
const [sourceA,sourceB]=sourceRefs;
const ready=requireSources(sourcePlan,[[sourceA,sourceA],[sourceA,sourceB]]);
assert.equal(ready.status,'ready');
assert.equal(ready.check({text:'ok',evidence:[sourceA]}).status,'cited');
assert.deepEqual(ready.check({text:'ok',evidence:[sourceB]}),{status:'missing',missing:[0]});
assert.deepEqual(requireSources(sourcePlan,[[sourceA],[]]),{status:'missing',missing:[1]});
assert.deepEqual(requireSources(sourcePlan,[[999]]),{status:'missing',missing:[0]});
assert.deepEqual(requireSources(sourcePlan,[]),{status:'invalid',reason:'groups'});
assert.deepEqual(ready.check({text:'ok',evidence:[]}),{status:'abstain'});
assert.deepEqual(ready.check({text:'ok',evidence:[sourceA,sourceA]}),{status:'invalid',reason:'duplicate'});
assert.deepEqual(ready.check({text:'ok',evidence:[999]}),{status:'invalid',reason:'unknown'});
assert.deepEqual(requireSources({},[[sourceA]]),{status:'invalid',reason:'plan'});
console.log('件数による先頭部分の一致 '+capped+'件、上限到達後の一致 '+saturated+'件');
console.log('Lean 追加'+proofs+'定理の公理を確認。選択 '+checked.size+'件、判定 '+(votes.size*2)+'件、全体上限 '+plans.size+'件を照合');
console.log('requireSources '+sourceCases.size+'件を照合。送信可能 '+sourceReady+'件、空でない引用 '+sourceReplied+'件');
console.log('算術マスク参照 '+maskCases+'件を照合');
console.log('Lean と planSources の出典ID列と最小費用 '+grids.size+'件を照合。送信可能 '+gridReady+'件');
