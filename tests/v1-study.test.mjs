import assert from 'node:assert/strict';
import test from 'node:test';
import {read,digest} from '../bench/v1/cases.mjs';
import {checkAnswer,blind,rate} from '../bench/v1/score.mjs';
import {usage} from '../bench/v1/run.mjs';
import {ballot,mask} from '../bench/v1/blind.mjs';
import {reconcile} from '../bench/v1/grade.mjs';
import {source,schedule} from '../bench/order100/plan.mjs';

const t={id:'a',gold:[1,2],answers:['白色','３つ'],
  brief:{input:'種類は？',notes:[{text:'白色'},{text:'３つ'}]}};
const job={t,ids:[2,1],method:'a'};
const response={text:'白色が3つ（メモ番号2）',evidence:[2,1]};
test('answer credit needs the complete available set without duplicates',()=>{
  assert.deepEqual(checkAnswer(job,response),{cited:true,literal:true});
  for(const evidence of [[1],[1,1],[1,2,1],[1,3],[]])
    assert.equal(checkAnswer(job,{...response,evidence}).cited,false);
  assert.equal(checkAnswer({...job,ids:[2]},response).literal,false);
  assert.equal(checkAnswer(job,{failure:'error'}).cited,false);
  assert.equal(checkAnswer(job,{...response,text:'白色です'}).literal,false);
  const absent={t:{gold:[],answers:[]},ids:[1]};
  assert.equal(checkAnswer(absent,{text:'情報不足',evidence:[]}).literal,true);
  assert.equal(checkAnswer(absent,{text:'情報不足です',evidence:[]}).literal,false);
});
test('recorded calls must match content, order, usage and success shape',()=>{
  const x={sequence:1,inputHash:digest('a'),milliseconds:0,inputTokens:1,cachedInputTokens:0,outputTokens:1};
  usage(x,'a',1);
  for(const bad of [{sequence:2},{inputHash:digest('b')},{milliseconds:NaN},{inputTokens:null},
    {outputTokens:-1},{cachedInputTokens:2},{failure:'error',useful:true},{failure:'error',text:'x'}])
    assert.throws(()=>usage({...x,...bad},'a',1));
});
test('blinding masks repeated prose citations but ratings use the unedited key',()=>{
  const a={job,response,cited:true}, b={...a,response:{...response,text:'白色が3つ（メモ１）'}};
  const rows=[a,{...a,job:{...job,method:'b'}},b,{...a,cited:false}];
  const view=ballot(rows);
  assert.equal(mask('メモの番号：１２ 3本'),'メモ■ 3本');
  assert.equal(view.length,2);
  assert.equal(view[0].text,view[1].text);
  assert.deepEqual(Object.keys(view[0]),['no','q','notes','text']);
  const review=blind(rows).map(({no,key})=>({no,key,ok:true}));
  assert.notEqual(review[0].key,review[1].key);
  assert.deepEqual(rate(rows,review).map(r=>r.ok),[true,true,true,false]);
  assert.throws(()=>rate(rows,review.slice(1)));
  assert.throws(()=>rate(rows,[...review].reverse()));
});
test('an agreed rating cannot be overridden and every disagreement needs a decision',()=>{
  const items=[{no:1,key:'a'},{no:2,key:'b'}], a={total:2,fail:{1:'wrong'}},b={total:2,fail:{}};
  const decision={ok:false,why:'missing restriction'};
  assert.throws(()=>reconcile(items,a,a,{1:decision}));
  assert.throws(()=>reconcile(items,a,b,{}));
  assert.throws(()=>reconcile(items,a,b,{1:{ok:true}}));
  assert.throws(()=>reconcile(items,a,{total:2,fail:{3:'x'}},{1:decision}));
  assert.deepEqual(reconcile(items,a,b,{1:decision}).map(r=>r.ok),[false,true]);
});
test('order study changes only the two declared Swift fields and the order of selected notes',()=>{
  const original=read('../answers60/Respond.swift'),text=source('text');
  assert.equal(original,source('evidence'));
  assert.notEqual(original,text);
  assert.deepEqual(original.split('\n').sort(),text.split('\n').sort());
  const runs=schedule();
  for(const [i,j] of [[0,1],[2,3]]){
    assert.deepEqual(runs[i].map(r=>r.prompt),runs[j].map(r=>r.prompt));
    for(const r of runs[i].filter(r=>r.input==='rank')){
      const q=runs[i].find(x=>x.t.id===r.t.id&&x.input==='reverse');
      const packet=JSON.parse(r.prompt);
      packet.references?.reverse();
      assert.equal(JSON.stringify(packet),q.prompt);
    }
  }
});
