// Keep the same model instructions, schema names and question/answer rubric.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {read,lines,digest,trials} from '../v1/cases.mjs';
import {base,cover,role,cat} from '../v1/run.mjs';
import kp from '../../src/index.js';

export const file=s=>read('../order100/'+s);
export const records=s=>lines('../order100/'+s+'.jsonl');
const locale=s=>s.normalize('NFKC').replace(/[\s\p{P}]/gu,'').toLowerCase();
const hashed=(xs,key)=>xs.map(x=>[digest('kamiprompt-order/'+key(x)),x])
  .sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,x])=>x);
export const outputs=['evidence','text','text','evidence'];
export const inputs=['rank','reverse','coverage'];
export const method=(input,output)=>input+'-'+output;

// Compile the same Swift file twice, swapping just the declaration pairs.
// Changing the type name or adding another instruction would be a confound.
export function source(output){
  assert(outputs.includes(output));
  const original=read('../answers60/Respond.swift');
  const fields=/^(    @Guide\([^\n]+\)\n    var evidence: \[Int\]\n)(    @Guide\([^\n]+\)\n    var text: String\n)/m;
  assert(fields.test(original));
  return output==='evidence'?original:original.replace(fields,'$2$1');
}

export function tasks(){
  const used=new Set(['dev','holdout','english'].flatMap(s=>trials(s).map(t=>locale(t.brief.input))));
  for(const name of ['context100','context60','validation100'])
    for(const r of lines('../'+name+'/input.jsonl'))
      for(const q of r.questions??[r])used.add(locale(q.request));
  const expected={absent:0,single:1,pair1:2,pair2:2,pair3:2};
  const scenes=records('input'),rows=[];
  assert.equal(scenes.length,20);
  assert.equal(new Set(scenes.map(x=>x.id)).size,20);
  for(const {id,notes,questions} of scenes){
    assert.equal(notes.length,8);
    assert.equal(new Set(notes.map(locale)).size,8);
    assert.equal(new Set(questions.flatMap(q=>q.ids)).size,7);
    assert.deepEqual(questions.map(q=>q.kind).sort(),Object.keys(expected).sort());
    const order=hashed(notes,s=>id+'/'+s);
    const candidates=order.map((text,i)=>({id:i+1,scope:'work',work:id,version:1,
      topic:'memo',recipients:[role],source:'human',text,referenceStatus:'verified',
      localPermission:true,expired:false,decisionStatus:'uncommitted'}));
    for(const {kind,q,ids,answers} of questions){
      assert(locale(q)&&!used.has(locale(q)));
      used.add(locale(q));
      assert.equal(ids.length,expected[kind]);
      assert.equal(answers.length,ids.length);
      const gold=ids.map((v,i)=>{
        assert(Number.isInteger(v)&&v>=1&&v<=8);
        const w=answers[i];
        assert(w.trim()&&notes[v-1].includes(w)&&!q.includes(w));
        assert.equal(notes.filter(s=>s.includes(w)).length,1);
        return order.indexOf(notes[v-1])+1;
      }).sort((a,b)=>a-b);
      rows.push({scene:id,id:id+'-'+kind,kind:kind.startsWith('pair')?'pair':kind,gold,answers,
        brief:{work:id,version:1,input:q,required:[{id:'r',key:'言語',value:'日本語'}],
          topics:['memo'],notes:candidates}});
    }
  }
  return hashed(rows,t=>t.brief.input);
}

export function schedule(){
  const cases=tasks().map((t,i)=>{
    const rank=kp.planContext(t.brief,role,base), coverage=kp.planContext(t.brief,role,cover);
    assert(rank.ok&&coverage.ok);
    const reversed=JSON.parse(rank.prompt);
    reversed.references?.reverse();
    const prompts={rank:rank.prompt,reverse:JSON.stringify(reversed),coverage:coverage.prompt};
    assert.equal(kp.bytes(prompts.rank),kp.bytes(prompts.reverse));
    return inputs.map((_,j)=>{
      const name=inputs[(i+j)%inputs.length],prompt=prompts[name];
      const {input,required,references=[]}=JSON.parse(prompt);
      assert.equal(input,t.brief.input);
      assert.deepEqual(required,t.brief.required);
      assert(kp.bytes(prompt)<=384);
      const ids=references.map(r=>r.id);
      assert.equal(new Set(ids).size,ids.length);
      for(const {id,source,text} of references)
        assert.deepEqual([source,text],['human',t.brief.notes[id-1].text]);
      return {t,prompt,input:name,ids};
    });
  });
  return outputs.map((output,i)=>{
    const start=i<2?0:50;
    return cases.slice(start,start+50).flat().map(x=>({...x,method:method(x.input,output)}));
  });
}

export const stream=jobs=>cat(jobs.map(x=>x.prompt));
export function lock(){
  const blocks=schedule();
  return {
    sources:Object.fromEntries(['input.jsonl','plan.mjs','PROTOCOL.ja.md','../v1/score.mjs',
      '../v1/run.mjs','../v1/blind.mjs','../v1/grade.mjs','score.mjs'].map(s=>[s,digest(file(s))])),
    swift:{evidence:digest(source('evidence')),text:digest(source('text'))},
    blocks:blocks.map(b=>digest(stream(b)))
  };
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const arg=process.argv[2];
  if(outputs.includes(arg))process.stdout.write(source(arg));
  else {
    assert.deepEqual(lock(),JSON.parse(file('design.json')));
    const blocks=schedule();
    assert(['0','1','2','3','counts'].includes(arg));
    process.stdout.write(stream(arg==='counts'?[...blocks[0],...blocks[3]]:blocks[Number(arg)]));
  }
}
