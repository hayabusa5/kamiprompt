import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {makeJobs, cases, englishCases} from '../bench/jobs.mjs';
import {referenceJobs} from '../bench/references.mjs';
import {bundle} from '../bench/recordings.mjs';

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const rolePosition = {predict:8,explore:9,integrate:10};
function load(name, jobs) {
  const english=name.endsWith('.en');
  const rows=read('bench/'+name+'.jsonl').trim().split('\n').map(JSON.parse);
  assert.equal(rows.length,jobs.length);
  assert.equal(new Set(rows.map(x=>x.id)).size,rows.length);
  return rows.map((row,i)=>{
    const j=jobs[i], raw=(english?englishCases:cases)[j.index];
    assert.equal(row.id,j.id);
    assert.equal(row.promptHash,createHash('sha256').update(j.prompt).digest('hex'));
    // These targets come straight from the fixture columns, independently of project().
    const required=raw.slice(3,6), extra=raw[rolePosition[j.role]], forbidden=raw.slice(6,8);
    assert.deepEqual(j.expected,[...required,extra]);
    assert.deepEqual(j.forbidden,forbidden);
    const input=JSON.parse(j.prompt.split('\n')[1]);
    assert.deepEqual(english?input.required:input.必須,required.slice(0,2));
    assert.deepEqual(english?input.selected:input.採用,[required[2]]);
    const hits = word=>row.output.includes(word);
    const fixed=required.filter(hits).length;
    const unwanted=forbidden.some(hits);
    return {mode:j.mode, fixed, role:hits(extra), unwanted, index:j.index, tokens:row.inputTokens,
      pass:fixed===3 && hits(extra) && !unwanted, marker:j.marker && hits(j.marker),
      input, ids:j.referenceIds, text:row.output, failed:Boolean(row.failure)};
  });
}

test('all four formats replay and match the published paired counts', ()=>{
  const rows=load('answers',makeJobs());
  assert.equal(rows.length,216);
  const expected={
    full:    [12618,119,51,25,0,21,4],
    routed:  [ 7392,122,53,29,0,23,6],
    shared:  [ 6945,137, 1, 1,0, 1,0],
    labeled: [ 8580,126,50,29,0,24,5]
  };
  for (const [mode,counts] of Object.entries(expected)){
    const r=rows.filter(x=>x.mode===mode);
    const sum=f=>r.reduce((n,y)=>n+Number(f(y)),0);
    assert.equal(r.length,54);
    assert.deepEqual([sum(x=>x.tokens),sum(x=>x.fixed),sum(x=>x.role),sum(x=>x.pass),sum(x=>x.unwanted),
      sum(x=>x.index<12&&x.pass),sum(x=>x.index>=12&&x.pass)],counts);
  }
  const agreement=[0,0,0,0];
  for(let i=0;i<rows.length;i+=4){
    const group=rows.slice(i,i+4);
    const routed=group.find(x=>x.mode==='routed'), labeled=group.find(x=>x.mode==='labeled');
    assert.deepEqual(routed.input,labeled.input);
    agreement[Number(routed.pass)*2+Number(labeled.pass)]++;
  }
  assert.deepEqual(agreement,[12,13,13,16]);
});

test('reference trials check the same cases, with the same note count in the follow-up',()=>{
  for (const matched of [false,true]){
    const rows=load(matched?'matched':'references',referenceJobs(matched));
    assert.equal(rows.length,36);
    for(const r of rows){
      assert.equal(r.input.参考.length,r.mode==='topic'?3:1);
      if(r.mode==='scoped')assert.deepEqual(r.ids,[10]);
      if(r.mode==='first')assert.deepEqual(r.ids,[10+r.index%3]);
    }
    for (const mode of [matched?'first':'topic','scoped']){
      const group=rows.filter(x=>x.mode===mode);
      assert.equal(group.length,18);
      const sum=f=>group.reduce((n,y)=>n+Number(f(y)),0);
      const counts=[sum(x=>x.tokens),sum(x=>x.pass),sum(x=>x.marker),sum(x=>x.ids.includes(10))];
      assert.deepEqual(counts,mode==='scoped'?[2875,8,15,18]:matched?[2868,6,4,6]:[3215,5,15,18]);
      assert.deepEqual(group.filter(x=>x.unwanted).map(x=>x.index),
        mode==='scoped'?[]:matched?[1,2,11,16]:[1,2,16]);
    }
  }
});

test('English prompt trials keep unanswered attempts in the denominator',()=>{
  const rows=load('answers.en',makeJobs(true));
  const expected={
    full:    [9882,93,44,10,0,0],
    routed:  [6124,107,42,13,0,1],
    shared:  [5778,109,4,3,0,0],
    labeled: [7096,125,46,14,0,1]
  };
  for (const [mode,counts] of Object.entries(expected)){
    const group=rows.filter(x=>x.mode===mode);
    assert.equal(group.length,54);
    const sum=f=>group.reduce((n,y)=>n+Number(f(y)),0);
    assert.deepEqual([sum(x=>x.tokens),sum(x=>x.fixed),sum(x=>x.role),sum(x=>x.pass),
      sum(x=>x.unwanted),sum(x=>x.failed)],counts);
  }
  for(const x of rows.filter(x=>x.failed)){
    assert.equal(x.text,'');
    assert.equal(x.index,4);
    assert.equal(x.pass,false);
  }
});

test('English note comparisons use 17 complete pairs and retain the incomplete one',()=>{
  for(const equal of [false,true]){
    const rows=load(equal?'matched.en':'references.en',referenceJobs(equal,true));
    const complete=rows.filter(x=>!rows.some(y=>y.index===x.index&&y.failed));
    assert.equal(rows.length,36);
    assert.equal(complete.length,34);
    assert.deepEqual(rows.filter(x=>x.failed).map(x=>x.index),equal?[12,12]:[12]);
    for(const mode of [equal?'first':'topic','scoped']){
      const all=rows.filter(x=>x.mode===mode), paired=complete.filter(x=>x.mode===mode);
      assert.equal(paired.length,17);
      assert.equal(paired.filter(x=>x.unwanted).length,mode==='scoped'?0:4);
      assert.equal(all.reduce((n,x)=>n+x.tokens,0),mode==='scoped'?2410:equal?2388:2648);
      assert.equal(all.filter(x=>x.marker).length,mode==='scoped'?10:equal?4:11);
      assert.equal(all.filter(x=>x.pass).length,mode==='scoped'?2:1);
      for(const x of all)assert.equal(x.input.references.length,mode==='topic'?3:1);
    }
  }
});

test('the offline viewer shows the archived notes and replies for every case',()=>{
  assert.equal(read('demo/records.js'),bundle());
});
