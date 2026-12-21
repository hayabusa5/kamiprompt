import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {planContext} from '../src/index.js';
import {trials} from '../bench/v1/cases.mjs';
import {role} from '../bench/v1/run.mjs';
import {summarize} from '../bench/v1/stress.mjs';
import {page,escape} from '../bench/v1/report.mjs';

test('a required input that cannot be sent is never a correct abstention',()=>{
  const rows=trials('holdout');
  assert(rows.some(t=>!t.gold.length));
  const result=summarize(rows,b=>planContext(b,role,{budget:{unit:'bytes',limit:10}}));
  assert.deepEqual(result,{hits:0,extra:0,exact:0,complete:0,abstain:0,bytes:0,tooLarge:100});
});

test('a recording cannot terminate the inline JSON element',()=>{
  const unsafe={text:'</script><img src=x> $& \u2028 \u2029',ids:['<',7]};
  assert(!escape(unsafe).includes('<'));
  assert.deepEqual(JSON.parse(escape(unsafe)),unsafe);
});

test('the offline report reproduces the measured and replayed totals separately',async()=>{
  const html=await page();
  assert(html.includes("default-src 'none'"));
  assert(!/<(?:script|img|link)\b[^>]*\b(?:src|href)\s*=/i.test(html.replace('<link rel="icon" href="data:,">','')));
  for(const tag of ['style','script']){
    const code=html.split('<'+tag+'>')[1].split('</'+tag+'>')[0];
    const digest=createHash('sha256').update(code).digest('base64');
    assert(html.includes(tag+"-src 'sha256-"+digest+"'"));
  }
  const payload=html.split('id="recordings">')[1].split('</script>')[0];
  assert(!payload.includes('<'));
  const data=JSON.parse(payload);
  for(const [chapter,dir,length] of [['search','v1',8],['order','order100',6],
    ['citations','citations100',8],['groups','groups100',11],['alternatives','alternatives100',4]]){
    const summary=JSON.parse(readFileSync(new URL('../bench/'+dir+'/summary.json',import.meta.url)));
    const methods=(summary.holdout??summary).methods;
    const rows=data[chapter];
    assert.equal(rows.length,100);
    assert.equal(new Set(rows.map(r=>r.id)).size,100);
    const keys=Object.keys(rows[0].results);
    assert.equal(keys.length,length);
    for(const key of keys){
      const expected=methods[key],cost=expected.cost??expected,all=expected.all??expected;
      const set=rows.map(r=>r.results[key]);
      const total=k=>set.reduce((n,r)=>n+Number(r[k]??0),0);
      const fields=chapter==='alternatives'?['ok','cited','documents']:['ok','extra','hits','exact'];
      for(const k of fields)assert.equal(total(k),all[k],key+' '+k);
      if(chapter==='alternatives'){
        assert.equal(total('choices'),1420);
        for(const q of rows){
          assert.equal(q.notes.length,12);
          assert.equal(q.canonical.length,q.needs.length);
          assert(q.needs.every(g=>g.some(n=>q.results[key].ids.includes(n))));
        }
      }
      assert.equal(total('bytes'),cost.bytes);
      assert.equal(total('bare'),cost.bare??cost.bareTokens);
      assert.equal(total('judging'),expected.judge?.input??0);
      assert.equal(total('answering'),cost.input??cost.inputTokens??expected.answer.input);
      assert.equal(set.filter(r=>r.action!=='skip').length,cost.calls??100);
      for(const r of set){
        if(r.action==='skip'){
          assert.equal(chapter,'groups');
          assert.equal(r.text,'情報不足');
          assert(!('prompt' in r));
          assert.equal(r.bytes+r.answering+r.bare,0);
        }else assert.equal(Buffer.byteLength(r.prompt),r.bytes);
      }
    }
  }
  const indexed=data.groups.map(r=>r.results['index-fields']);
  assert.equal(indexed.filter(r=>r.ok).length,97);
  assert.equal(indexed.filter(r=>r.action==='skip').length,40);
  assert.equal(data.groups.filter(r=>r.results['rank-plain'].ok).length,73);
});
