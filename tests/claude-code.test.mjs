import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync,linkSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const cli=fileURLToPath(new URL('../claude-code/',import.meta.url));
const example=()=>JSON.parse(readFileSync(join(cli,'example.json'),'utf8'));
const profile='.kamiprompt.claude.json';
const unix={skip:process.platform==='win32'};

function setup(t) {
  const cwd=mkdtempSync(join(tmpdir(),'kp test '));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const config=join(cwd,'My Config');
  const write=value=>writeFileSync(join(cwd,profile),JSON.stringify(value));
  const run=(args,dir=cwd,location=config)=>spawnSync(process.execPath,args,{
    cwd:dir,encoding:'utf8',env:{...process.env,CLAUDE_CONFIG_DIR:location}
  });
  const plan=(...args)=>run([join(cli,'plan.cjs'),...args]);
  const install=(...args)=>run([join(cli,'install.cjs'),...args]);
  return {cwd,config,write,run,plan,install};
}
function good(result) {
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stderr,'');
  assert(!result.stdout.endsWith('\n'));
  return JSON.parse(result.stdout);
}
function stopped(result,code,reason) {
  assert.equal(result.status,code,result.stderr);
  assert.equal(result.stdout,'');
  assert.match(result.stderr,reason);
  assert.doesNotMatch(result.stderr,/非公開|夕凪公園|星空観察会|月見広場/);
}

test('Claude demo and request use a projected, byte-bounded prompt',t=>{
  const {plan,write}=setup(t);
  const s=example();
  const a=good(plan('見本'));
  assert.deepEqual(Object.keys(a),['input','required','selected','references']);
  assert.equal(a.input,s.input);
  assert.deepEqual(a.references,[{id:1,source:'human',text:s.notes[0].text}]);
  assert.deepEqual(a.required,s.required);
  assert.deepEqual(a.selected,s.choices);
  s.notes[0].privateField='非公開';
  s.required[0].metadata='非公開';
  write(s);
  assert.deepEqual(good(plan()),a);
  const input="星空観察会の会場を '英語' で $HOME & *";
  const r=plan(input);
  assert.deepEqual(good(r),{...a,input});
  assert(Buffer.byteLength(r.stdout)<=s.inputBytes);
  assert(!r.stdout.includes('非公開'));
  stopped(plan('非公開','extra'),1,/依頼/);
  stopped(plan('非公開'.repeat(200)),3,/入力上限/);
});

test('Claude consent is explicit at both levels, including for mandatory sources',t=>{
  const {plan,write}=setup(t);
  for (const consent of [false,undefined,'true',1]) {
    const s=example();
    s.shareWithClaude=consent;
    write(s);
    stopped(plan(),1,/共有/);
    s.shareWithClaude=true;
    s.notes[0].shareWithClaude=consent;
    write(s);
    assert.equal(good(plan()).references,undefined);
    write({...s,sourceGroups:[[1]]});
    stopped(plan(),2,/資料/);
  }
});

test('Claude role and rejection checks survive consent, duplicates and conflicts',t=>{
  const {write,plan}=setup(t);
  for(const change of [{localPermission:false},{recipients:['write']},{expired:true},
      {source:'model'},{referenceStatus:'pending'},{expiresAt:0},{topic:'別件'}]) {
    const s=example();
    Object.assign(s.notes[0],change);
    write(s);
    assert.equal(good(plan()).references,undefined);
  }
  const s=example();
  s.notes[1].shareWithClaude=false;
  s.notes[1].text=s.notes[0].text;
  write(s);
  assert.equal(good(plan()).references,undefined);
  // Removing the recipient or changing the topic changes the scope of
  // rejection. Turning off sharing alone leaves that scope intact.
  for (const change of [{recipients:['write']},{topic:'別件'},
      {scope:'work',work:'different',version:1},{source:'model'}]) {
    const other=structuredClone(s);
    Object.assign(other.notes[1],change);
    write(other);
    assert.deepEqual(good(plan()).references.map(n=>n.id),[1]);
  }
  const c=example();
  c.notes[0].factKey='受付';
  c.notes[2].factKey='受付';
  // A hidden alternative cannot suppress a visible fact. An explicit
  // rejection in scope still vetoes copies, as exercised above.
  write(c);
  assert.deepEqual(good(plan()).references.map(n=>n.id),[1]);
  c.notes[2].shareWithClaude=true;
  write(c);
  assert.equal(good(plan()).references,undefined);
});

test('Claude distinguishes malformed profiles, consent and required work',t=>{
  const {plan,write}=setup(t);
  for (const bad of [null,[],true,1,'非公開']) {
    write(bad);
    stopped(plan(),1,/形式/);
  }
  write({});
  stopped(plan(),1,/共有/);
  for (const work of [undefined,'   ',null,1]) {
    write({shareWithClaude:true,work,input:'非公開'});
    stopped(plan(),1,/work/);
  }
  write({shareWithClaude:true,work:'sample'});
  stopped(plan(),1,/依頼/);
  assert.deepEqual(good(plan('質問')),{input:'質問'});
});

test('Claude groups require all fields, with no text or partial packet on failure',t=>{
  const {plan,write}=setup(t);
  const s=example();
  write({...s,sourceGroups:[[1,2],[1,3]]});
  assert.deepEqual(good(plan()).references.map(r=>r.id),[1]);
  for(const groups of [[[1],[3]],[[1],[99]],[[2]],[[]]]) {
    write({...s,sourceGroups:groups});
    stopped(plan(),2,/資料/);
  }
  write({...s,sourceGroups:[]});
  stopped(plan(),1,/形式/);
  for(const sourceGroups of [undefined,[[1]]]) {
    write({...s,sourceGroups,inputBytes:12});
    stopped(plan(),3,/入力上限/);
  }
});

test('Claude checks the last profile read and the expiry after it',t=>{
  const {write,run}=setup(t);
  const s=example();
  // In the child only, model concurrent changes on the second file read.
  const boot="const fs=require('node:fs');let reads=0;const open=fs.openSync;"+
    "let now=100;Date.now=()=>now;fs.openSync=(p,...args)=>{"+
    "if(p==='.kamiprompt.claude.json' && ++reads===2){ACTION}return open(p,...args)};"+
    "require('node:module').runMain()";
  for (const sourceGroups of [undefined,[[1]]]) {
    s.notes[0].expiresAt=101;
    for (const action of ['now=101;', "fs.writeFileSync(p,'{}');"]) {
      write({...s,sourceGroups});
      stopped(run(['-e',boot.replace('ACTION',action),join(cli,'plan.cjs')]),2,/失効/);
    }
  }
});

test('Claude uses only the current directory and only a valid regular profile',t=>{
  const {cwd,write,plan,run}=setup(t);
  stopped(plan('非公開'),1,/\.kamiprompt\.claude\.json/);
  write(example());
  const nested=join(cwd,'nested');
  mkdirSync(nested);
  stopped(run([join(cli,'plan.cjs')],nested),1,/作業フォルダ/);
  for (const data of [{...example(),apple:'非公開'}, {...example(),notes:[null]},
      {...example(),notes:[example().notes[0],example().notes[0]]}]) {
    write(data);
    stopped(plan(),1,/形式/);
  }
  const path=join(cwd,profile);
  for (const data of [Buffer.from([0xc0,0xaf]),'{非公開',Buffer.alloc(1024*1024+1)]) {
    writeFileSync(path,data);
    stopped(plan(),1,/形式/);
  }
  assert.equal(good(plan('見本')).references.length,1);
  rmSync(path);
  mkdirSync(path);
  stopped(plan(),1,/形式/);
});

test('Claude refuses symbolic and hard links to profiles',unix,t=>{
  const {cwd,plan}=setup(t);
  const src=join(cwd,'other.json'),path=join(cwd,profile);
  writeFileSync(src,JSON.stringify(example()));
  for (const link of [symlinkSync,linkSync]) {
    link(src,path);
    stopped(plan(),1,/形式/);
    rmSync(path);
  }
});

test('Explicit Claude install is self-contained, checkable and scoped',unix,t=>{
  const {cwd,config,run,install,write}=setup(t);
  assert.equal(install().status,1);
  assert.equal(install('--project','--check').status,1);
  assert.equal(install('--user','--force').status,1);
  assert.deepEqual(readdirSync(cwd),[]);
  for(const [scope,dir] of [['--user',config],['--project',join(cwd,'.claude')]]) {
    const skill=join(dir,'skills','kamiprompt');
    const helper=join(skill,'claude-code','plan.cjs');
    assert.equal(install(scope).status,0);
    assert.deepEqual(readdirSync(dir),['skills']);
    assert.equal(install(scope,'--check').status,0);
    assert.equal(install(scope).status,0);
    const spec=readFileSync(join(skill,'SKILL.md'),'utf8');
    assert.match(spec,/^disable-model-invocation: true$/m);
    assert.doesNotMatch(spec,/\$ARGUMENTS|!\x60/);
    assert.equal(good(run([helper,'見本'])).references.length,1);
    writeFileSync(join(dir,profile),JSON.stringify(example()));
    stopped(run([helper]),1,/作業フォルダ/);
    write(example());
    assert.equal(good(run([helper])).input,example().input);
    rmSync(join(cwd,profile));
    writeFileSync(helper,'custom');
    assert.equal(install(scope,'--check').status,1);
    assert.equal(install(scope).status,1);
    assert.equal(readFileSync(helper,'utf8'),'custom');
  }
});

test('Claude installation avoids command collisions and unsafe destinations',unix,t=>{
  const {cwd,config,run,install}=setup(t);
  for(const dest of ['relative',join(cwd,'$USER'),join(cwd,'with*wildcard')]) {
    assert.equal(run([join(cli,'install.cjs'),'--user'],cwd,dest).status,1);
  }
  assert.deepEqual(readdirSync(cwd),[]);
  mkdirSync(join(config,'commands'),{recursive:true});
  writeFileSync(join(config,'commands','kamiprompt.md'),'custom');
  assert.equal(install('--user').status,1);
  assert(!existsSync(join(config,'skills')));
  symlinkSync(config,join(cwd,'.claude'));
  assert.equal(install('--project').status,1);
  assert(!existsSync(join(config,'skills')));
});
