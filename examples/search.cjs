'use strict';
// 合成資料を信頼済みのアプリが管理する例。利用者が入力するのは質問だけ。
const {packContext,selectContext,createMemory,createAppleJudge}=require('..');

const input=process.argv[2]||'開館時間を教えて';
const texts=[
  '本の貸し出しは一度に五冊までです。',
  '返却箱は建物の東側にあります。',
  '読書会は毎月第3土曜日に開きます。',
  '開館時間は午前9時から午後6時までです。',
  '資料の複写は一枚10円です。',
  '休館日は毎週火曜日です。'
];
const memory=createMemory({notes:texts.map((text,i)=>({
  id:i+1,text,topic:'読書室',recipients:['guide'],scope:'library',
  source:'human',referenceStatus:'verified',localPermission:true,
  decisionStatus:'uncommitted',expired:false
}))});
const readState=()=>({
  work:'reading-room',input,topics:['読書室'],
  required:[{id:'format',key:'形式',value:'根拠がある範囲で日本語で答える'}],
  ...memory.snapshot()
});
async function run(){
  const executable=process.argv[3];
  const result=executable?
    await selectContext(readState,'guide',createAppleJudge({executable}),{searchLimit:4}):
    packContext(readState(),'guide',{searchLimit:4});
  if(!['selected','none'].includes(result.reason)) {
    console.error('判定未完了',result.reason);
    process.exitCode=2;
    return;
  }
  console.log(JSON.stringify(result.packet));
}
run().catch(()=>{console.error('依頼と実行環境を確認してください。');process.exitCode=1;});
