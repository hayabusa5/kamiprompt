'use strict';

const {planSources}=require('../src/index.js');

// The form and its trusted data sources already have field names. Never infer
// authority from a field name supplied by a model or by the reference text.
const catalog=[
  {id:'doc1',fields:['start'],text:'受付開始は午前九時です。'},
  {id:'doc2',fields:['venue'],text:'会場は中央ホールです。'},
  {id:'doc3',fields:['start','venue'],text:'中央ホールで午前九時から受け付けます。'}
];
const request={input:'受付の開始時刻と会場は？',fields:['start','venue']};

function makePlan({limit=250,reserve=12,paused=[],fields=request.fields}={}){
  const notes=catalog.map(({id,text})=>({id,text,source:'human',scope:'library',topic:'intake',
    recipients:['guide'],decisionStatus:'uncommitted',referenceStatus:'verified',
    localPermission:true,expired:false}));
  const brief={work:'event',input:request.input,required:[{id:1,key:'形式',value:'一文'}],
    topics:['intake'],notes,blocked:paused};
  const groups=fields.map(key=>catalog.filter(row=>row.fields.includes(key)).map(row=>row.id));
  return planSources(brief,'guide',groups,{budget:{unit:'bytes',limit,reserve}});
}

// Only prompt goes to the answer model. Verify request identity, permissions
// and freshness before sending and before displaying the result.
async function answer(generate,options){
  const p=makePlan(options);
  if(p.status!=='ready')return p;
  return p.check(await generate(p.prompt));
}

if(require.main===module){
  // No API call. Replace this stub with your model and validate its text.
  const generate=async prompt=>{
    const refs=JSON.parse(prompt).references;
    const text=refs.length===1?refs[0].text:refs.map(r=>r.text.replace(/です。$/u,'')).join('、')+'です。';
    return {text,evidence:refs.map(r=>r.id)};
  };
  (async()=>{
    const result=makePlan();
    console.log(result.status,result.usage,result.sourceIds);
    console.log(await answer(generate));
    console.log(await answer(generate,{paused:['doc3']}));
    console.log(await answer(generate,{paused:['doc3'],limit:280}));
    // A reply citing only the time is withheld even if it sounds plausible.
    console.log(await answer(async()=>({text:'午前九時です。',evidence:['doc1']}),
      {paused:['doc3'],limit:280}));
  })().catch(err=>{console.error(err);process.exitCode=1;});
}
module.exports={catalog,request,makePlan,answer};
