import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {evaluateValidation} from '../bench/validation100/score.mjs';
import {sceneComparison,diagnose} from '../bench/validation100/paired.mjs';
import {samples as initial} from '../bench/context100/plan.mjs';
import {samples as pairs} from '../bench/context60/fixture.mjs';
import {samples as last} from '../bench/validation100/plan.mjs';
import {retentionText} from '../bench/report-more.mjs';

test('the report distinguishes retained instructions from all instructions',()=>{
  assert.equal(retentionText({requiredKept:499,answers:500},String),'必須条件を保持した指示は499 / 500件でした。');
});

test('the 260 questions have distinct ids and requests across the three suites',()=>{
  const qs=[...initial,...pairs,...last];
  assert.equal(qs.length,260);
  assert.equal(new Set(qs.map(q=>q.id)).size,260);
  const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');
  assert.equal(new Set(qs.map(q=>normalize(q.request))).size,260);
});
test('signs are paired within scenes, reject missing questions or duplicated identities',()=>{
  const data=[1,2,3,4].flatMap(scene=>[1,2,3,4].map(n=>{
    const id=scene+'-'+n;
    return {orig:{scene,id,ok:false},next:{scene,id,ok:n<3}};
  }));
  assert.deepEqual(sceneComparison(data,'orig','next'),{gains:8,drops:0,up:4,down:0,tied:0,signP:0.125});
  assert.equal(sceneComparison(data,'orig','orig').signP,1);
  assert.throws(()=>sceneComparison(data.slice(1),'orig','next'));
  assert.throws(()=>sceneComparison([data[1],...data.slice(1)],'orig','next'));
});
test('the recorded validation comparisons recover net gains and account for all scenes',async()=>{
  const {result,rows}=await evaluateValidation();
  assert.deepEqual(result,JSON.parse(readFileSync(new URL('../bench/validation100/summary.json',import.meta.url))));
  const d=diagnose(rows);
  for(const [arm,stat] of Object.entries(d.vsCurrent)){
    assert.equal(stat.gains-stat.drops,result.methods[arm].joint-result.methods.current.joint);
    assert.equal(stat.up+stat.down+stat.tied,25);
    assert.equal(stat.bothPassed,result.methods[arm].byKind.pair);
    assert(stat.bothPassed<=stat.bothDelivered && stat.bothDelivered<=25);
  }
});
test('offline page contains all attempts including failures, without external resources',()=>{
  const report=fileURLToPath(new URL('../bench/report.mjs',import.meta.url));
  const page=execFileSync(process.execPath,[report],{encoding:'utf8',maxBuffer:2*1024*1024});
  assert.equal((page.match(/<details\b/g)??[]).length,260);
  assert.equal((page.match(/class="sentence"/g)??[]).length,1680);
  assert.equal((page.match(/<script\b/g)??[]).length,1);
  assert.doesNotMatch(page,/\b(?:undefined|NaN)\b|(?:src|href)=["'](?:https?:|\/\/)|<iframe\b/);
  assert.match(page,/処理失敗/);
  assert.match(page,/Apple単一が88問、追加試験のApple複数が94問/);
  assert.match(page,/両方に成功した90問のうち32問/);
  assert.match(page,/引用を隠した別採点/);
  assert.match(page,/必須条件を保持した指示は500 \/ 500件/);
  assert.match(page,/選別時間はどちらも1問あたりの合計/);
  assert.match(page,/この100問の回答生成時間は、文字検索で合計約69秒、Apple複数で選別時間も含めて合計約275秒/);
  assert.match(page,/正しい出典番号を理由に合格とし、番号を隠した再点検でも内容は合格/);
  assert.match(page,/95パーセンタイル0.74秒/);
  assert.match(page,/95パーセンタイル0.88秒/);
  for (const [suite,count] of [['initial',100],['pairs',60],['validation',100]])
    assert.equal((page.match(new RegExp('data-suite="'+suite+'"','g'))??[]).length,count);
});
