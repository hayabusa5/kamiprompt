'use strict';

// No network, model SDK, path arguments or recursive project discovery.
const fs = require('node:fs');
const path = require('node:path');
const {planContext} = require('../src/context.js');
const {planSources} = require('../src/sources.js');

const PROFILE = '.kamiprompt.claude.json';
const LIMIT = 1024 * 1024;
const FIELDS = new Set([
  'shareWithClaude','work','version','input','goal','required','choices','adopted','rejected',
  'topics','notes','blocked','revision','inputBytes','sourceGroups'
]);
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const stop = reason => ({reason});

function readProfile(file) {
  const before = fs.lstatSync(file);
  if (!before.isFile() || before.nlink !== 1 || before.size > LIMIT) throw Error('profile');
  const fd = fs.openSync(file, fs.constants.O_RDONLY |
    (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
  try {
    const current = fs.fstatSync(fd);
    if (!current.isFile() || current.dev !== before.dev || current.ino !== before.ino ||
        current.nlink !== 1 || current.size > LIMIT) throw Error('profile');
    const data = Buffer.alloc(current.size + 1);
    let offset = 0;
    while (offset < data.length) {
      const n = fs.readSync(fd,data,offset,data.length-offset,null);
      if (!n) break;
      offset += n;
    }
    if (offset !== current.size) throw Error('profile');
    return data.subarray(0,offset);
  } finally {
    fs.closeSync(fd);
  }
}

function select(profile,request) {
  if (!record(profile)) return stop('invalid');
  if (profile.shareWithClaude !== true) return stop('consent');
  if (Object.keys(profile).some(k=>!FIELDS.has(k))) return stop('invalid');
  if (typeof profile.work!=='string' || !profile.work.trim()) return stop('work');
  const {shareWithClaude, inputBytes=2048, sourceGroups, notes=[], ...brief} = profile;
  if (!Array.isArray(notes) || notes.some(n=>!record(n))) return stop('invalid');
  if (request.trim()) brief.input=request;
  if (typeof brief.input!=='string' || !brief.input.trim()) return stop('request');
  // Keep denials in scope even where there is no consent to share the text.
  // Only the projection can leave this process.
  brief.notes=notes.map(n=>({...n,localPermission:n.localPermission===true && n.shareWithClaude===true}));
  const opts={budget:{unit:'bytes',limit:inputBytes},conflictPolicy:'omit'};
  if (sourceGroups!==undefined) {
    const plan=planSources(brief,'claude',sourceGroups,opts);
    if (plan.status==='ready') return {prompt:plan.prompt};
    if (plan.status==='invalid') return stop('invalid');
    return stop(['requiredTooLarge','stale'].includes(plan.reason)?plan.reason:'sources');
  }
  const plan=planContext(brief,'claude',{...opts,searchLimit:4});
  if (!plan.ok || plan.reason==='stale') return stop(plan.reason);
  return {prompt:plan.prompt};
}

const errors={
  unknown:'作業フォルダ直下に .kamiprompt.claude.json がありません。/kamiprompt 見本 で試せます。',
  consent:'Claudeへの共有が許可されていません。',
  work:'設定の work にプロジェクト名を指定してください。',
  request:'短い依頼文を指定してください。',
  invalid:'設定の形式を確認してください。',
  requiredTooLarge:'必須部分が入力上限に収まりません。',
  sources:'必要な資料をそろえられませんでした。',
  stale:'資料が変更または失効しました。最新の情報で再試行してください。'
};

function prepare(argv) {
  if (argv.length>1) return stop('request');
  const [request=''] = argv;
  const demo=request.trim()==='見本';
  const file=demo?path.join(__dirname,'example.json'):PROFILE;
  let first;
  try {
    first=readProfile(file);
  } catch(err) {
    return stop(!demo && err.code==='ENOENT'?'unknown':'invalid');
  }
  const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(first));
  const result=select(data,demo?'':request);
  if (result.prompt) {
    // Include the time taken by the final disk read in the expiry check.
    try { if (!readProfile(file).equals(first)) return stop('stale'); }
    catch { return stop('stale'); }
    const used=new Set((JSON.parse(result.prompt).references??[]).map(r=>r.id));
    const now=Date.now();
    if (data.notes?.some(n=>used.has(n.id) && n.expiresAt!=null && n.expiresAt<=now))
      return stop('stale');
  }
  return result;
}

if(require.main===module){
  let result;
  try {result=prepare(process.argv.slice(2));} catch {result=stop('invalid');}
  if (result.prompt) process.stdout.write(result.prompt);
  else {
    console.error('KamiPrompt '+errors[result.reason]);
    process.exitCode=result.reason==='requiredTooLarge'?3:
      ['sources','stale'].includes(result.reason)?2:1;
  }
}
