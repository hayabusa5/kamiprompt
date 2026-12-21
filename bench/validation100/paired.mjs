// Exploratory, paired by question. A scene is the unit for the sign test:
// the four prompts sharing a pool of references need not be independent.
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {evaluateValidation} from './score.mjs';
import {arms} from './plan.mjs';

export function sceneComparison(rows,baseline,alternative) {
  const scenes=new Map();
  let gains=0,drops=0;
  for (const row of Object.values(rows)) {
    const a=row[baseline], b=row[alternative];
    assert.equal(a.scene,b.scene);
    assert.equal(a.id,b.id);
    const d=Number(b.ok)-Number(a.ok);
    if (d>0) gains++;
    if (d<0) drops++;
    const set=scenes.get(a.scene)??new Map();
    assert(!set.has(a.id));
    set.set(a.id,d);
    scenes.set(a.scene,set);
  }
  const ds=[...scenes.values()].map(set=>{
    assert.equal(set.size,4);
    return [...set.values()].reduce((sum,x)=>sum+x,0);
  });
  const up=ds.filter(x=>x>0).length, down=ds.filter(x=>x<0).length;
  const n=up+down;
  let term=1, cumulative=1;
  for(let i=1;i<=Math.min(up,down);i++) {
    term=term*(n-i+1)/i;
    cumulative+=term;
  }
  return {gains,drops,up,down,tied:ds.length-n,signP:Math.min(1,2*cumulative/(2**n))};
}

export function diagnose(rows) {
  const result={};
  for (const method of arms) {
    const attempts=Object.values(rows).map(row=>row[method]);
    const pairs=attempts.filter(x=>x.kind==='pair');
    const full=pairs.filter(x=>x.gold.every(id=>x.chosen.includes(id)));
    assert.equal(pairs.length,25);
    assert(pairs.filter(x=>x.ok).every(x=>full.includes(x)));
    result[method]={...sceneComparison(rows,'current',method),
      bothDelivered:full.length,bothPassed:full.filter(x=>x.ok).length};
  }
  return {vsCurrent:result,appleVsSearch:sceneComparison(rows,'rank4','apple')};
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(JSON.stringify(diagnose((await evaluateValidation()).rows),null,2));
