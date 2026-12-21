// Capture only deterministic calls from the 0.2.2 API. Input fixtures do not
// depend on the implementation being checked. No installed old version needed.
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import kp from '../src/index.js';

const roles=['predict','explore','integrate','writer'];
const note=(id,text,other={})=>({id,text,scope:'work',work:'demo',version:4,
  recipients:roles,source:'human',referenceStatus:'verified',expired:false,
  localPermission:true,decisionStatus:'uncommitted',topic:'desk',...other});
function fixture(i){
  return {work:'demo',version:4,input:['資料の場所','Library opening hours','何曜日に開館？','雨の駅'][i%4],
    goal:'簡潔に答える',required:[{id:'required',key:'language',value:'日本語'}],
    choices:[{id:'hours',key:'entry',value:'自由'},{id:'ticket',key:'entry',value:'要予約'},
      {id:'detail',key:'length',value:'一文'}],
    adopted:i&1?['hours','ticket','detail']:['ticket'],rejected:i&2?['hours']:[],
    questions:['時刻'],supplement:'要点',vocabulary:['貸出'],
    topics:i%13?['desk']:[],blocked:i&4?[2]:[],revision:i,
    notes:[note(1,'資料は二階の本棚。'),note(2,'開館は月曜日。',{recipients:['explore','writer']}),
      note('2','Library opening hours: Monday 9', {source:'verified'}),
      note(3,'駅の床が雨で濡れた。',{scope:'library',work:null,version:null}),
      note(4,'資料は二階の本棚。',{decisionStatus:i&8?'rejected':'uncommitted'}),
      note(5,'雨の駅の入場券',{version:i&16?4:3}),note(6,'自由',{decisionId:'hours',decisionStatus:'adopted'}),
      note(7,'雨の "記録"\n\\😀',{localPermission:!(i&32)}),
      note(8,'Library opening date',{expiresAt:i&64?100:101}),
      note(9,'資料室は入口脇',{recipients:['another']})]};
}

// Captured with the 0.2.2 checkout at 5e818b2a148f264a0c4311b004d3c46bc7424bc3.
export const baseline='27ee6971a99e15f1d9c196373c9a65b05c10a888bb1e9d1fbe2ceba778968784';
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  assert.equal(await capture(kp,true),baseline);
  console.log('1,024 legacy input and role combinations match 0.2.2');
}

export async function capture(api,verifyPlan=false){
  const h=createHash('sha256');
  const record=x=>h.update(JSON.stringify(x)+'\n');
  for(let i=0;i<256;i++)for(const role of roles){
    const brief=fixture(i);
    const opts={clock:()=>100,maxItems:i%7,maxBytes:[0,65,122,384,4096][i%5],
      ...(i&128?{searchLimit:1+i%5}:{})};
    const p=api.packContext(brief,role,opts);
    record(p);
    const actions=[];
    const chosen=await api.selectContext(()=>brief,role,({memo,request})=>{
      actions.push([memo,request]);
      if(i%19===0)throw Error('unavailable');
      return i%7!==0&&(memo.length+i)%3!==0;
    },{...opts,mode:i%2?'all':'unique',maxCandidates:i%11});
    record([chosen,actions]);
    if(verifyPlan){
      const full=api.planContext(brief,role,{...opts,budget:{unit:'bytes',limit:65536}});
      assert.equal(full.prompt,p.prompt);
      assert.deepEqual(full.audit,p.audit);
      assert.equal(full.referenceBytes,p.referenceBytes);
    }
    const memory=api.createMemory(brief);
    record(memory.snapshot());
    record([memory.pause(1),memory.put({...brief.notes[0],text:'登録を更新'}),
      memory.resume(1),memory.forget(2),memory.forget(2)]);
    record(api.createMemory(memory.snapshot()).snapshot());
    let state=api.start(brief);
    for(const [op,value] of [['adopt','hours'],['reject','ticket'],['reject','ticket'],['clear','ticket']]){
      const after=api.decide(state,op,value);
      record([state===after,after]);state=after;
    }
    for(const recipient of roles.slice(0,3)){
      const {state:pending,ticket}=api.request(state,recipient);
      state=api.receive(pending,ticket,recipient+' approved');
      record([ticket,state,api.project(state,recipient),api.references(state,recipient)]);
    }
    const sealed=api.decide(state,'seal');
    record([api.complete(state),sealed,api.decide(sealed,'reopen')]);
  }
  return h.digest('hex');
}
