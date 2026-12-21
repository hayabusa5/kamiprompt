'use strict';
const {createMemory,packContext,selectContext,createAppleJudge}=require('..');
const {notes,...brief}=require('./context.json');
const memory=createMemory({notes});
const readState=()=>({...brief,...memory.snapshot()});

async function main() {
  const executable=process.argv[2];
  const result=executable?
    await selectContext(readState,'write',createAppleJudge({executable}),{mode:'all'}):
    packContext(readState(),'write');
  console.log('次のAIに渡す内容');
  console.log(JSON.stringify(result.packet));
  console.log('短縮する場合');
  console.log(result.prompt);
  console.log('手元だけの採否記録');
  console.log(result.reason,result.audit);
  if (executable && ['timeout','unavailable','invalid','stale','aborted'].includes(result.reason)) process.exitCode=2;
}
main().catch(()=>{ console.error('実行条件を確認してください。');process.exitCode=1; });
