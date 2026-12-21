'use strict';
const assert = require('node:assert/strict');
const {createMemory, planContext, selectPlan} = require('../src/index.js');

const meta = {source:'human', scope:'work', work:'cafe', version:1,
  referenceStatus:'verified', localPermission:true, expired:false,
  decisionStatus:'uncommitted'};
const note = (id, text, recipients, topic, extra={}) =>
  ({...meta, id, text, recipients, topic, ...extra});

async function run() {
  const memory = createMemory({revision:0, notes:[
    note('beans','豆は棚Aに12袋ある',['predict','integrate'],'在庫'),
    note('milk','牛乳は火曜の午前に納品される',['integrate'],'配送'),
    note('menu','季節メニュー',['predict'],'商品'),
    note('expired','旧冷蔵庫は廃止済み',['predict'],'設備',{expiresAt:50})
  ]});
  let brief = {work:'cafe', version:1, input:'明日の朝番へ在庫と配送予定を渡す',
    topics:['在庫','配送','商品','設備'], required:[{id:'lang',key:'言語',value:'日本語'}],
    choices:[{id:'beans',key:'対象',value:'豆の在庫'}, {id:'seasonal',key:'対象',value:'季節メニュー'}],
    adopted:['beans'], rejected:['seasonal'], notes:[], blocked:[], revision:0};
  const read = () => ({...brief, ...memory.snapshot()});
  const options = {clock:()=>100, budget:{unit:'bytes',limit:2048}};

  const predict = planContext(read(),'predict',options);
  const integrate = planContext(read(),'integrate',options);
  assert.deepEqual(predict.prompt.includes('豆は棚Aに12袋ある'),true);
  assert.deepEqual(integrate.prompt.includes('牛乳は火曜の午前に納品される'),true);
  assert(!predict.prompt.includes('旧冷蔵庫'));
  assert(!predict.prompt.includes('季節メニュー'));

  const before = memory.snapshot();
  assert.deepEqual(memory.apply(before.revision,[
    {op:'put',note:note('beans','豆は棚Aに18袋ある',['predict','integrate'],'在庫')},
    {op:'pause',id:'menu'}, {op:'forget',id:'expired'}
  ]),{applied:true,revision:1});
  assert.deepEqual(memory.apply(0,[{op:'resume',id:'menu'}]),{applied:false,revision:1});
  assert.deepEqual(memory.apply(memory.revision,[{op:'resume',id:'menu'}]),{applied:true,revision:2});
  brief.revision=memory.revision;

  let delayedResult;
  let useOld = true;
  const oldState = {...brief, ...before};
  const delayedRead = () => useOld ? oldState : read();
  delayedResult = await selectPlan(delayedRead,'predict',async () => {
    useOld = false;
    await new Promise(resolve=>setTimeout(resolve,5));
    return true;
  },options);
  assert.equal(delayedResult.reason,'stale');
  const current = planContext(read(),'predict',options);
  assert(current.prompt.includes('豆は棚Aに18袋ある'));
  assert.equal(memory.snapshot().notes.some(n=>n.id==='expired'),false);
  return {predict, integrate, delayedResult, current, revision:memory.revision};
}

if (require.main === module) run().then(r=>console.log(JSON.stringify({revision:r.revision,
  delayed:r.delayedResult.reason},null,2))).catch(error=>{console.error(error);process.exitCode=1;});
module.exports={run};
