import assert from 'node:assert/strict';
import test from 'node:test';
import {blindText,checkRating,reviewLines,validAnswer} from '../bench/scoring.mjs';
import {countKept,inspectValidation} from '../bench/validation100/score.mjs';
import {required} from '../bench/validation100/plan.mjs';
import {checked} from '../bench/masked/plan.mjs';
import {sensitivity} from '../bench/masked/score.mjs';
import {evaluate} from '../bench/context100/grade.mjs';

test('consensus is binding and adjudicating a split needs a reason',()=>{
  for(const v of [false,true]) {
    assert.doesNotThrow(()=>checkRating(v,v,v));
    assert.throws(()=>checkRating(v,v,!v,'override'));
    assert.throws(()=>checkRating(v,!v,v,' '));
    assert.doesNotThrow(()=>checkRating(v,!v,v,'根拠と原文を照合した'));
  }
  assert.throws(()=>checkRating(0,0,false,'invalid'));
});

test('reviewers see content without scoring metadata or generated citations',()=>{
  for(const s of ['（メモ3）','（メモ番号8）','（メモ2, 1）','（メモ2, メモ3）','（メモ1と3）',
    '（メモ1、3）','(メモ９)','【出典：3】','[メモ1]','メモ1']){
    const raw='16時（平日）です'+s+'。';
    assert.equal(blindText(raw),'16時（平日）です。');
    const projected=reviewLines([{key:'secret',id:'secret',question:'いつ',facts:['16時'],text:raw,evidence:42}]);
    assert.deepEqual(JSON.parse(projected),[1,'いつ',['16時'],'16時（平日）です。']);
  }
  assert.equal(blindText('水温は（27度）、資料は2冊。'),'水温は（27度）、資料は2冊。');
});

test('all arms handle whitespace and evidence-free responses consistently',()=>{
  for(const text of ['情報不足',' 情報不足\n','　情報不足　']){
    assert(validAnswer(text,false));
    assert(!validAnswer(text,true));
  }
  for(const text of ['','   ','（メモ2）','情報不足（メモ2）']){
    assert(!validAnswer(text,false));assert(!validAnswer(text,true));
  }
  assert(validAnswer('16時です（メモ1）',true));
});

test('measure required items from the actual serialized packets',async()=>{
  const values=[{required},{},{required:[]},{required:[{...required[0],value:'別の指示'}]}];
  assert.equal(countKept(values.map(x=>({body:JSON.stringify(x)}))),1);
  const {items}=await inspectValidation();
  assert.equal(countKept(items),500);
  assert.equal(items.filter(r=>r.failed).length,5);
  assert(items.filter(r=>r.failed).every(r=>!r.support));
});

test('preserved adjudication differs on one string used by exactly three methods',async()=>{
  const {result}=await evaluate();
  assert.deepEqual(result.review.corrections,[{key:'f4348e320c86451c',
    affected:[['A04','apple'],['A04','filteredLexical'],['A04','appleAll']]}]);
  assert.deepEqual(Object.values(result.answers).map(x=>x.joint),[90,93,81,88,94,94,94]);
  assert.equal(result.pairedAnswers.find(r=>r.left==='appleAll').pairedP,0.2890625);
});

test('the independent content check cannot change evidence or the primary ratings',async()=>{
  const rows=await checked(),score=await sensitivity();
  assert.doesNotMatch(reviewLines(rows),/メモ(?:番号)?\s*[0-9０-９]|"key"|"method"/);
  assert.deepEqual([score.affected,score.distinct,score.agreement],[60,37,36]);
  const delta=[];
  for(const [suite,methods] of Object.entries(score.suites))
    for(const [method,r] of Object.entries(methods)){
      if(r.changed.length)delta.push([suite,method,...r.changed]);
      assert(Math.abs(r.primary-r.masked)<=r.affected);
    }
  assert.deepEqual(delta.sort(),['apple','appleAll','filteredLexical'].map(k=>['context100',k,'A04']).sort());
});
