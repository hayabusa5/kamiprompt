#!/usr/bin/env node
'use strict';

const {parseArgs}=require('node:util');
const {packContext,selectContext,createAppleJudge}=require('../src/index.js');

const help=[
  'kamiprompt --role 担当 [--packet | --compact | --explain] [--max-bytes 384] [--max-items 8] [--search-limit 件数]',
  '           [--apple 実行ファイルの絶対パス [--unique] [--max-candidates 8] [--timeout-ms 15000]]',
  '標準入力から依頼とメモのJSONを一つ読み、担当に渡す通常形式のJSONを出力します。',
  '通常はworkとversionを含みます。--compact で省略、--explain で手元の採否を確認します。',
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
    'max-bytes':arg,'max-items':arg,'search-limit':arg,'max-candidates':arg,'timeout-ms':arg
  }});
  if (v.help) return console.log(help);
  if(!v.role || [v.packet,v.compact,v.explain].filter(Boolean).length>1) throw Error('options');
  const opts={};
  for (const [k,name] of Object.entries({'max-bytes':'maxBytes','max-items':'maxItems','search-limit':'searchLimit',
      'max-candidates':'maxCandidates','timeout-ms':'timeoutMs'})) {
    if (v[k]===undefined) continue;
    if(!/^\d+$/.test(v[k])) throw Error('limit');
    opts[name]=Number(v[k]);
  }
  if(v.apple===undefined && (v.unique || v['max-candidates']!==undefined || v['timeout-ms']!==undefined))
    throw Error('apple');
  // Trusted operational options always come from argv, not from the data.
  const judge=v.apple===undefined?null:createAppleJudge({executable:v.apple,timeoutMs:opts.timeoutMs});
  const data=await readBrief();
  const result=judge?await selectContext(()=>data,v.role,judge,{...opts,mode:v.unique?'unique':'all'}):
    packContext(data,v.role,opts);
  if(['stale','timeout','invalid','unavailable','aborted','tooManyCandidates'].includes(result.reason)) {
    console.error('参考メモを見送りました。'+result.reason);
    process.exitCode=2;
  }
  console.log(v.explain?JSON.stringify(result,null,2):v.compact?result.prompt:JSON.stringify(result.packet));
}
run().catch(()=>{
  console.error('入力または実行条件を確認してください。kamiprompt --help');
  process.exitCode=1;
});
