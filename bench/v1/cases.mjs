// A case's title, question type, gold IDs and values never enter the brief.
// Remove any position advantage in the synthetic source and assign fresh IDs.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
export const digest=data=>createHash('sha256').update(data).digest('hex');
export const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');
export const lines=file=>read(file).trimEnd().split('\n').map(l=>JSON.parse(l));
export const fingerprints={
  dev:'9d4ce5276603c23a08257f287fad006e398bcf8972207874d88d3da3ffad3dc1',
  english:'88fdbe41e70b0011d82bf7da6dc69bdbdfb1028a6559ffacd76838952b74454c',
  holdout:'7ce7335f2d8724b01753343cb2a3798dab66f297081f4f95e6411da10eb75c7b'
};
const norm=s=>s.normalize('NFKC').replace(/[\s\p{P}]/gu,'').toLowerCase();
const sizes={direct:1,paraphrase:1,multi:2,absent:0};
function sorted(xs,key) {
  return xs.map(x=>[digest('kamiprompt-v1/'+key(x)),x])
    .sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,x])=>x);
}
function prior() {
  return new Set(['context100','context60','validation100'].flatMap(d=>
    lines('../'+d+'/input.jsonl').flatMap(s=>(s.questions??[s]).map(q=>norm(q.request)))));
}
export function trials(split) {
  assert(Object.hasOwn(fingerprints,split));
  const file=split+'.jsonl';
  assert.equal(digest(read(file)),fingerprints[split]);
  const scenes=lines(file), used=prior();
  if(split==='holdout') for(const t of trials('dev'))used.add(norm(t.brief.input));
  assert.equal(scenes.length,25);
  assert.equal(new Set(scenes.map(s=>s.id)).size,25);
  const rows=[];
  for(const s of scenes) {
    assert.equal(typeof s.id,'string');
    assert.equal(s.notes.length,8);
    assert.equal(new Set(s.notes.map(norm)).size,8);
    assert.deepEqual(s.questions.map(q=>q.kind).sort(),Object.keys(sizes).sort());
    const order=sorted(s.notes,t=>s.id+'/'+t);
    const notes=order.map((text,i)=>({id:i+1,scope:'work',work:s.id,version:1,
      topic:'memo',recipients:['explore'],source:'human',text,referenceStatus:'verified',
      localPermission:true,expired:false,decisionStatus:'uncommitted'}));
    for(const {q,kind,ids,answers} of s.questions) {
      assert(norm(q)&&!used.has(norm(q)),'Duplicate or empty question');
      used.add(norm(q));
      assert.equal(ids.length,sizes[kind]);
      assert.equal(new Set(ids).size,ids.length);
      assert.equal(answers.length,ids.length);
      const gold=ids.map((i,j)=>{
        assert(Number.isInteger(i)&&i>=1&&i<=8&&answers[j].trim());
        assert(s.notes[i-1].includes(answers[j]),'Answer missing from source');
        return order.indexOf(s.notes[i-1])+1;
      }).sort((a,b)=>a-b);
      const brief={work:s.id,version:1,input:q,topics:['memo'],notes,
        required:[split==='english'?{id:'r',key:'language',value:'English'}:{id:'r',key:'言語',value:'日本語'}]};
      rows.push({scene:s.id,id:s.id+'-'+kind,kind,gold,answers,brief});
    }
  }
  return sorted(rows,t=>t.brief.input);
}
