import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {read,lines,digest,trials} from '../v1/cases.mjs';
import {base,cover,role,cat} from '../v1/run.mjs';
import {source,outputs,stream,tasks as earlier} from '../order100/plan.mjs';
import kp from '../../src/index.js';

export const file=name=>read('../citations100/'+name);
export const records=name=>lines('../citations100/'+name+'.jsonl');
const norm=s=>s.normalize('NFKC').replace(/[\s\p{P}]/gu,'').toLowerCase();
const sort=(xs,key)=>xs.map(x=>[digest('kamiprompt-citations/'+key(x)),x])
  .sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,x])=>x);
const evidenceHash=s=>digest('evidence-v1/'+s);

export function tasks(){
  const prior=[...earlier(),...['dev','holdout','english'].flatMap(trials)];
  const used=new Set(prior.map(t=>norm(t.brief.input)));
  for(const dir of ['context100','context60','validation100'])
    for(const s of lines('../'+dir+'/input.jsonl'))
      for(const q of s.questions??[s])used.add(norm(q.request));
  const lengths={single:1,pair1:2,pair2:2,absent:0,partial:1};
  const scenes=records('input'),labels=JSON.parse(file('independent.json')),tags=new Set(),rows=[];
  const incomplete=[];
  assert.equal(scenes.length,20);
  assert.equal(new Set(scenes.map(s=>s.id)).size,20);
  for(const {id,notes,questions} of scenes){
    assert.equal(notes.length,8);
    assert.equal(new Set(notes.map(norm)).size,8);
    assert.equal(new Set(questions.flatMap(x=>x.ids)).size,6);
    assert.deepEqual(questions.map(q=>q.kind).sort(),Object.keys(lengths).sort());
    const sorted=sort(notes,s=>id+'/'+s);
    const masked=notes.slice().sort((a,b)=>evidenceHash(a)<evidenceHash(b)?-1:1);
    const pool=sorted.map((text,i)=>({id:i+1,text,source:'human',scope:'work',
      recipients:[role],work:id,version:1,topic:'memo',decisionStatus:'uncommitted',
      localPermission:true,referenceStatus:'verified',expired:false}));
    for(const {kind,q,ids,answers} of questions){
      const tag=evidenceHash(q).slice(0,10);
      if(kind==='partial')incomplete.push(tag);
      assert(norm(q)&&!used.has(norm(q))&&!tags.has(tag));
      used.add(norm(q));tags.add(tag);
      assert.equal(ids.length,lengths[kind]);assert.equal(answers.length,ids.length);
      assert.deepEqual(labels[tag].slice().sort(),ids.map(i=>masked.indexOf(notes[i-1])+1).sort());
      const known=ids.map((i,j)=>{
        const a=answers[j];
        assert(Number.isInteger(i)&&i>0&&i<=8&&a.trim()&&!q.includes(a)&&notes[i-1].includes(a));
        assert.equal(notes.filter(s=>s.includes(a)).length,1);
        return sorted.indexOf(notes[i-1])+1;
      }).sort((a,b)=>a-b);
      const goal=kind==='partial'?[]:known;
      rows.push({id:id+'-'+kind,scene:id,kind:kind.startsWith('pair')?'pair':kind,known,
        gold:goal,answers:kind==='partial'?[]:answers,brief:{work:id,version:1,input:q,
          required:[{id:'r',key:'言語',value:'日本語'}],topics:['memo'],notes:pool}});
    }
  }
  assert.equal(Object.keys(labels).length,100);
  assert.deepEqual(JSON.parse(file('partial.json')).sort(),incomplete.sort());
  return sort(rows,t=>t.brief.input);
}
export function schedule(){
  const cases=tasks().map((t,i)=>['rank','coverage'].map((_,j)=>{
    const input=(i+j)%2?'coverage':'rank';
    const plan=kp.planContext(t.brief,role,input==='rank'?base:cover);
    assert(plan.ok&&plan.usage.used===kp.bytes(plan.prompt)&&plan.usage.used<=384);
    const packet=JSON.parse(plan.prompt),refs=packet.references??[];
    assert.deepEqual(packet.required,t.brief.required);
    assert.equal(packet.input,t.brief.input);
    const ids=refs.map(({id,source,text})=>{
      assert.deepEqual([source,text],['human',t.brief.notes[id-1].text]);
      return id;
    });
    assert.equal(new Set(ids).size,ids.length);
    return {t,input,plan,prompt:plan.prompt,ids};
  }));
  return outputs.map((output,i)=>{
    const at=i<2?0:50;
    return cases.slice(at,at+50).flat().map(x=>({...x,method:x.input+'-'+output}));
  });
}
export function lock(){
  const names=['input.jsonl','independent.json','partial.json','original/input.jsonl',
    'original/first-reader.json','original/second-reader.json',
    'PROTOCOL.ja.md','SOURCES.ja.md','plan.mjs','score.mjs',
    '../v1/score.mjs','../v1/blind.mjs','../v1/grade.mjs','../../src/citations.js'];
  // Preserve the exact design-time sources. Run the current implementation
  // against every recorded prompt and check its results against the frozen run.
  const archive={'plan.mjs':'original/plan.mjs.txt','../../src/citations.js':'original/citations.js.txt'};
  return {sources:Object.fromEntries(names.map(n=>[n,digest(file(archive[n]??n))])),
    swift:outputs.map(o=>digest(source(o))),blocks:schedule().map(b=>digest(stream(b)))};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  assert.deepEqual(lock(),JSON.parse(file('design.json')));
  const arg=process.argv[2];
  assert(['0','1','2','3','counts'].includes(arg));
  const blocks=schedule();
  process.stdout.write(stream(arg==='counts'?[...blocks[0],...blocks[3]]:blocks[Number(arg)]));
}
