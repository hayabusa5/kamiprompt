// Offline replay only. No model, network, Git history or lock regeneration.
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {read,digest,lines,trials,fingerprints} from './cases.mjs';
import {cat,judgeLines} from './run.mjs';
import {rate,report,summary,evaluate} from './score.mjs';
import {ballot} from './blind.mjs';
import {grades} from './grade.mjs';
import {metered,stress} from './stress.mjs';

const json=file=>JSON.parse(read(file));
const hash=s=>digest('evidence-v1/'+s);
const actual=path=>digest(read(path));
const splits=Object.keys(fingerprints);
export const dataFiles=[
  'design.json','datasets.json','original/holdout.jsonl','original/english.jsonl',
  'original/english-independent.json','holdout-independent.json','reader-a.json','reader-b.json',
  'adjudication.json','holdout-ratings.jsonl','SOURCES.ja.md','blind.mjs','grade.mjs',
  ...splits.map(s=>s+'.jsonl'),...['dev','holdout'].flatMap(s=>
    ['answers','votes','counts','meters'].map(n=>s+'-'+n+'.jsonl'))
];

function independent(name) {
  const originals=lines(name+'.jsonl'), votes=json(name+'-independent.json');
  const keys=new Set(), disagreements=[];
  for(const scene of originals){
    const notes=scene.notes.slice().sort((a,b)=>hash(a)<hash(b)?-1:1);
    for(const {q,ids,kind} of scene.questions){
      const key=hash(q).slice(0,10);
      assert(!keys.has(key));
      keys.add(key);
      const expected=ids.map(i=>notes.indexOf(scene.notes[i-1])+1).sort();
      const received=votes[key].slice().sort();
      if(String(expected)!==String(received)){
        disagreements.push(scene.id+'-'+kind);
        if(kind==='multi'){
          const fixed=lines('english.jsonl').find(s=>s.id===scene.id);
          assert.deepEqual(fixed.notes,scene.notes);
          const revised=fixed.questions.find(x=>x.kind===kind);
          assert.equal(revised.q,q);
          assert.deepEqual(revised.ids.map(i=>notes.indexOf(scene.notes[i-1])+1).sort(),received);
        }
      }
    }
  }
  assert.equal(keys.size,100);
  assert.equal(Object.keys(votes).length,100);
  return disagreements.sort();
}

export function checkDesign(){
  const design=json('design.json'), datasets=json('datasets.json');
  const archive={'cases.mjs':'original/cases.mjs.txt','../../src/budget.js':'original/budget.js.txt',
    'stress.mjs':'original/stress.mjs.txt','../../src/context.js':'original/context.js.txt',
    '../../src/search.js':'original/search.js.txt'};
  assert.equal(datasets.oldDesign,actual('design.json'));
  assert.equal(datasets.newParser,actual('cases.mjs'));
  assert.deepEqual(datasets.datasets,fingerprints);
  let parser=read(archive['cases.mjs']);
  for(const s of splits){
    const source=(s==='dev'?'':'original/')+s+'.jsonl';
    assert.equal(actual(source),design.fingerprints[s]);
    assert.equal(digest(cat(judgeLines(trials(s)))),datasets.questions[s]);
    parser=parser.replace(design.fingerprints[s],fingerprints[s]);
  }
  assert.equal(read('cases.mjs'),parser);
  for(const [name,sha] of Object.entries(design.files))
    assert.equal(actual(archive[name]??name),sha,name);
  assert.deepEqual(independent('holdout'),[]);
  assert.deepEqual(independent('original/english'),
    ['E03-absent','E03-multi','E23-absent','E24-absent','E24-multi']);
}

export async function study(){
  checkDesign();
  const dev=await evaluate('dev'), raw=await evaluate('holdout');
  const ratings=grades(raw);
  assert.deepEqual(ratings,lines('holdout-ratings.jsonl'));
  const rows=rate(raw,ratings), readerSheet=digest(cat(ballot(raw).map(x=>JSON.stringify(x))));
  assert.equal(readerSheet,'0194c7f5ddfbe7a720358e9c9e7f0a0e531a64d7b752557b42ecc31befec68c3');
  const disputed=Object.keys(json('adjudication.json'));
  const permissive=summary(rate(raw,ratings.map(x=>disputed.includes(String(x.no))?{...x,ok:true}:x)));
  const results={
    dev:report(dev),holdout:report(rows),
    readers:{distinct:ratings.length,disputed:disputed.length,readerSheet,
      acceptDisputed:Object.fromEntries(Object.entries(permissive).map(([k,v])=>[k,v.ok]))},
    stress:Object.fromEntries(splits.map(s=>[s,stress(s)])),
    meters:{dev:metered('dev'),holdout:metered('holdout')}
  };
  return {dev,rows,results};
}
export async function verified(){
  const lock=json('recordings.json');
  assert.deepEqual(Object.keys(lock.files).sort(),[...dataFiles,'summary.json'].sort());
  for(const [f,sha] of Object.entries(lock.files))assert.equal(actual(f),sha,f);
  const out=await study();
  assert.deepEqual(out.results,json('summary.json'));
  return out;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const {results:r}=await verified();
  console.log('1.0 • 300 queries, 1,600 votes, 1,600 answers, 1,600 prompt counts, '+
    (r.meters.dev.strings+r.meters.holdout.strings)+' budget strings, '+r.readers.distinct+' rated texts verified');
}
