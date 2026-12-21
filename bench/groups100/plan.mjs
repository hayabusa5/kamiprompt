import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {digest,read,lines,trials} from '../v1/cases.mjs';
import {base,cover,role,cat} from '../v1/run.mjs';
import {source,tasks as order} from '../order100/plan.mjs';
import {tasks as citations} from '../citations100/plan.mjs';
import {columns,policy} from './policies.mjs';
import {planContext,bytes} from '../../src/index.js';

export const file=name=>read('../groups100/'+name);
export const records=name=>lines('../groups100/'+name+'.jsonl');
const unique=xs=>new Set(xs).size===xs.length;
const norm=s=>s.normalize('NFKC').replace(/[\s\p{P}]/gu,'').toLowerCase();
const sort=(xs,key)=>xs.map(x=>[key(x),x]).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,x])=>x);
const mask=s=>digest('aspect/v1/'+s);
const tag=q=>mask(q).slice(0,10);
const fieldCounts={single:1,pair:2,joint:2,partial:2,absent:1};

// Verify both blind readings without replacing their original decisions.
function reconcile(){
  const original=records('original/input'),current=records('input');
  const first=JSON.parse(file('original/independent.json'));
  const last=JSON.parse(file('independent.json'));
  for(const [data,reader,old] of [[original,first,true],[current,last,false]]){
    const truth={},partial=[];
    for(const {notes,questions} of data){
      const ordered=sort(notes,n=>mask(n.text));
      for(const {fields,q,kind} of questions){
        const key=tag(q);
        truth[key]=ordered.flatMap(({fields:keys},j)=>fields.some(x=>keys.includes(x))?[j+1]:[]);
        if(kind==='partial')partial.push(key);
      }
    }
    assert.equal(Object.keys(truth).length,100);
    if(old){
      assert.deepEqual(truth.aa42a80741,[4]);
      truth.aa42a80741=[4,7];
    }else{
      assert(partial.includes('b41f750b76'));
      partial.splice(partial.indexOf('b41f750b76'),1);
    }
    assert.deepEqual(reader.ids,truth);
    assert.deepEqual(reader.partial.slice().sort(),partial.sort());
  }
  assert.equal(tag(original[9].questions[3].q),'aa42a80741');
  original[9].questions[3]=current[9].questions[3];
  assert.deepEqual(original,current);
  return current;
}
export function tasks(){
  const prior=[...order(),...citations(),...['dev','holdout','english'].flatMap(trials)];
  const used=new Set(prior.map(t=>norm(t.brief.input)));
  for(const dir of ['context100','context60','validation100'])
    for(const scene of lines('../'+dir+'/input.jsonl'))
      for(const q of scene.questions??[scene])used.add(norm(q.request));
  assert.equal(used.size,760);
  const scenes=reconcile(),rows=[];
  assert(scenes.length===20&&unique(scenes.map(s=>s.id)));
  for(const {id,notes,questions} of scenes){
    assert.equal(notes.length,8);
    assert(unique(notes.map(n=>norm(n.text))));
    assert(unique(notes.flatMap(n=>n.fields))&&unique(questions.flatMap(q=>q.fields)));
    assert.deepEqual(questions.map(x=>x.kind).sort(),Object.keys(fieldCounts).sort());
    const sorted=sort(notes,n=>digest('groups100/notes/'+id+'/'+n.text));
    const catalog=sorted.map(({fields},i)=>({id:i+1,fields}));
    const pool=sorted.map(({text},i)=>({id:i+1,text,source:'human',scope:'work',work:id,version:1,
      recipients:[role],topic:'memo',decisionStatus:'uncommitted',referenceStatus:'verified',
      localPermission:true,expired:false}));
    for(const {kind,fields:wanted,q,parts,answers} of questions){
      assert(!used.has(norm(q))&&norm(q));
      used.add(norm(q));
      assert.equal(wanted.length,fieldCounts[kind]);
      assert.equal(answers.length,wanted.length);
      assert.equal(parts.length,wanted.length);
      // Recover identifiers from the independent answer excerpts. The index
      // supplied to the policy cannot see answers, gold, kind, or known.
      const byAnswer=answers.map((a,i)=>{
        assert(parts[i]&&q.includes(parts[i]));
        if(a===null)return [];
        assert(a.trim()&&!q.includes(a));
        const ids=pool.filter(n=>n.text.includes(a)).map(n=>n.id);
        assert.equal(ids.length,1);return ids;
      });
      assert.deepEqual(columns(wanted,catalog),byAnswer);
      const known=[...new Set(byAnswer.flat())].sort((a,b)=>a-b);
      assert.equal(known.length,{single:1,pair:2,joint:1,partial:1,absent:0}[kind]);
      const complete=!answers.includes(null);
      assert.equal(complete,!['absent','partial'].includes(kind));
      rows.push({id:id+'-'+kind,scene:id,kind,known,gold:complete?known:[],answers:complete?answers:[],
        wanted,catalog,brief:{work:id,version:1,input:q,required:[{id:'r',key:'言語',value:'日本語'}],
          topics:['memo'],notes:pool}});
    }
  }
  return sort(rows,t=>digest('groups100/question/'+t.brief.input));
}
function planFor(name,{brief,wanted,catalog}){
  if(name!=='index')return planContext(brief,role,name==='rank'?base:cover);
  const candidates=new Set(columns(wanted,catalog).flat());
  const blocked=catalog.filter(n=>!candidates.has(n.id)).map(n=>n.id);
  return planContext({...brief,blocked},role,{budget:base.budget});
}
export function schedule(){
  const methods=['rank','coverage','index'];
  return tasks().flatMap((t,i)=>methods.map((_,j)=>{
    const method=methods[(i+j)%methods.length];
    const plan=planFor(method,t);
    assert(plan.ok&&['none','selected'].includes(plan.reason));
    const {prompt}=plan, packet=JSON.parse(prompt);
    assert(plan.usage.used===bytes(prompt)&&plan.usage.used<=384);
    assert.equal(packet.input,t.brief.input);
    assert.deepEqual(packet.required,t.brief.required);
    const ids=(packet.references??[]).map(({id,source,text})=>{
      assert.deepEqual([source,text],['human',t.brief.notes[id-1].text]);return id;
    });
    assert(unique(ids));
    const gate=policy(method==='index'?'fields':'plain',plan,t.wanted,t.catalog);
    assert(['ready','missing'].includes(gate.status));
    if(gate.status==='ready')assert.equal(gate.prompt,prompt);
    return {t,method,plan,prompt,ids,send:gate.status==='ready'};
  }));
}
export const inputs=jobs=>cat(jobs.filter(j=>j.send).map(j=>j.prompt));
export function lock(){
  const names=['PROTOCOL.ja.md','SOURCES.ja.md','input.jsonl','independent.json',
    'original/input.jsonl','original/independent.json','plan.mjs','policies.mjs','score.mjs',
    '../v1/score.mjs','../v1/blind.mjs','../v1/grade.mjs','../../src/citations.js',
    '../../src/context.js','../../src/budget.js','../../src/search.js'];
  const jobs=schedule();
  // The design fingerprints cover the original programs. The replay below
  // still uses today's package for every decision, prompt and score.
  const archive={'plan.mjs':'original/plan.mjs.txt','../../src/citations.js':'original/citations.js.txt',
    '../../src/budget.js':'original/budget.js.txt','../../src/context.js':'../v1/original/context.js.txt',
    '../../src/search.js':'../v1/original/search.js.txt'};
  return {sources:Object.fromEntries(names.map(n=>[n,digest(file(archive[n]??n))])),
    swift:digest(source('text')),inputs:digest(inputs(jobs)),
    calls:jobs.filter(j=>j.send).length};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  assert.deepEqual(lock(),JSON.parse(file('design.json')));
  process.stdout.write(inputs(schedule()));
}
