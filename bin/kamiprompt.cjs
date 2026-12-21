#!/usr/bin/env node
'use strict';

const {parseArgs}=require('node:util');
const {packContext,selectContext,planContext,selectPlan,createAppleJudge}=require('../src/index.js');

const help=[
  'kamiprompt --role 担当 [--packet | --compact] [--explain] [--max-bytes 384] [--max-items 8]',
  '           [--input-bytes 全体上限 [--reserve-bytes 予約分]] [--search-limit 件数 [--search-mode bm25|coverage]]',
  '           [--omit-conflicts]   同じfactKeyに複数の本文がある参考メモや確定項目と重なるメモを保留',
  '           [--apple 実行ファイルの絶対パス [--unique] [--max-candidates 8] [--timeout-ms 15000]]',
  '標準入力から依頼とメモのJSONを一つ読み、担当に渡す通常形式のJSONを出力します。',
  '通常はworkとversionを含みます。--compact で省略、--explain で手元の採否を確認します。',
  '--input-bytes 指定時は --explain に形式を併記できます。監査結果の prompt が実測した文字列です。',
  '--max-bytes は参考配列の上限、--input-bytes は渡すJSON全体の上限です。必須部分が入らなければ終了コード3を返します。',
  'Appleを明示すると役立つ候補を複数残します。--unique は真が1件のときだけ残します。'
].join('\n');

async function readBrief() {
  const parts=[];
  let size=0;
  for await (const part of process.stdin) {
    size+=part.length;
    if(size>4*1024*1024) throw Error('oversize');
    parts.push(part);
  }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)));
}
async function run() {
  const flag={type:'boolean'}, arg={type:'string'};
  const {values:v}=parseArgs({options:{
    help:{type:'boolean',short:'h'},role:arg,packet:flag,compact:flag,explain:flag,apple:arg,unique:flag,
    'max-bytes':arg,'max-items':arg,'search-limit':arg,'max-candidates':arg,'timeout-ms':arg,
    'input-bytes':arg,'reserve-bytes':arg,'search-mode':arg,'omit-conflicts':flag
  }});
  if (v.help) return console.log(help);
  const planning=v['input-bytes']!==undefined;
  if(!v.role || (v.packet&&v.compact) || (!planning&&v.explain&&(v.packet||v.compact)))
    throw Error('options');
  const opts={};
  for (const [k,name] of Object.entries({'max-bytes':'maxBytes','max-items':'maxItems','search-limit':'searchLimit',
      'max-candidates':'maxCandidates','timeout-ms':'timeoutMs'})) {
    if (v[k]===undefined) continue;
    if(!/^\d+$/.test(v[k])) throw Error('limit');
    opts[name]=Number(v[k]);
  }
  if(v.apple===undefined && (v.unique || v['max-candidates']!==undefined || v['timeout-ms']!==undefined))
    throw Error('apple');
  if(v['search-mode']!==undefined) opts.searchMode=v['search-mode'];
  if(v['omit-conflicts']) opts.conflictPolicy='omit';
  if(planning) {
    const limit=v['input-bytes'], reserve=v['reserve-bytes']??'0';
    if(!/^\d+$/.test(limit)||!/^\d+$/.test(reserve))throw Error('budget');
    opts.budget={unit:'bytes',limit:Number(limit),reserve:Number(reserve)};
    opts.format=v.compact?'compact':'packet';
  } else if(v['reserve-bytes']!==undefined)throw Error('budget');
  // Trusted operational options always come from argv, not from the data.
  const judge=v.apple===undefined?null:createAppleJudge({executable:v.apple,timeoutMs:opts.timeoutMs});
  const data=await readBrief();
  const pack=planning?planContext:packContext, select=planning?selectPlan:selectContext;
  const result=judge?await select(()=>data,v.role,judge,{...opts,mode:v.unique?'unique':'all'}):
    pack(data,v.role,opts);
  if(result.ok===false){
    if(v.explain){
      const reasons=Object.create(null);
      for(const {reason} of result.audit) reasons[reason]=(reasons[reason]??0)+1;
      console.error(JSON.stringify({reason:result.reason,usage:result.usage,judged:result.judged,reasons}));
    }else console.error('必須部分が上限を超えます。requiredTooLarge '+result.usage.shortfall+' bytes');
    process.exitCode=3;
    return;
  }
  if(['stale','timeout','invalid','unavailable','aborted','tooManyCandidates'].includes(result.reason)) {
    console.error('参考メモを見送りました。'+result.reason);
    process.exitCode=2;
  }
  if(v.explain) console.log(JSON.stringify(result,null,2));
  else if(planning) process.stdout.write(result.prompt);
  else console.log(v.compact?result.prompt:JSON.stringify(result.packet));
}
run().catch(()=>{
  console.error('入力または実行条件を確認してください。kamiprompt --help');
  process.exitCode=1;
});
