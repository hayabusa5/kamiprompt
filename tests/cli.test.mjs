import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const path=fileURLToPath(new URL('../bin/kamiprompt.cjs',import.meta.url));
const fixture=readFileSync(new URL('../examples/context.json',import.meta.url),'utf8');
const run=(args,input=fixture)=>spawnSync(process.execPath,[path,...args],{input,encoding:'utf8'});
test('default CLI returns the packet, compact strips bookkeeping and audit stays local',()=>{
  const out=run(['--role','write']);
  assert.equal(out.status,0);
  assert.equal(out.stderr,'');
  const body=JSON.parse(out.stdout);
  assert.deepEqual(Object.keys(body),['work','version','goal','input','required','selected','references']);
  assert.deepEqual(body,JSON.parse(run(['--packet','--role','write']).stdout));
  const compact=JSON.parse(run(['--compact','--role','write']).stdout);
  assert.deepEqual(Object.keys(compact),['input','required','selected','references']);
  for(const key of Object.keys(compact)) assert.deepEqual(body[key],compact[key]);
  assert.equal(body.references.length,2);
  assert(!out.stdout.includes('各自で道具'));
  assert.equal(JSON.parse(run(['--packet','--role','write','--max-bytes','0']).stdout).version,2);
  const audit=JSON.parse(run(['--role','check','--explain']).stdout);
  assert.deepEqual(audit.packet.references.map(h=>h.id),[2]);
  assert.equal(audit.judged,0);
});
test('bounded CLI drops references and signals expiry at the final check',()=>{
  const s=JSON.parse(fixture);
  s.notes[0].expiresAt=101;
  // The child clock crosses the exact deadline before releasing the JSON.
  const boot='let now=100;Date.now=()=>now++;require(process.argv.splice(1,1)[0])';
  const r=spawnSync(process.execPath,['-e',boot,path,'--role','write','--input-bytes','2048'],
    {input:JSON.stringify(s),encoding:'utf8'});
  assert.equal(r.status,2,r.stderr);
  assert.match(r.stderr,/stale/);
  const data=JSON.parse(r.stdout);
  assert.deepEqual(data.required,s.required);
  assert.equal(data.references,undefined);
  assert(!r.stdout.endsWith('\n'));
});
test('bad input and broken flags give no output and no user data on stderr',()=>{
  for(const [args,body] of [
    [['--role','write'],'{"privateInput":"Sensitive data"}'],
    [['--role','write'],Buffer.from([0xC0,0xAF])],
    [['--role','write'],'{"input":"Sensitive data"'],
    [['--role','write','--explain','--packet'],fixture],
    [['--role','write','--unique'],fixture],
    [['--role','write','--compact','--packet'],fixture],
    [['--role','write','--compact','--explain'],fixture],
    [['--role','write','--max-items','-1'],fixture],
    [['--role','write','--apple','Sensitive data'],fixture],
    [[],fixture]
  ]) {
    const r=run(args,body);
    assert.equal(r.status,1);
    assert.equal(r.stdout,'');
    assert(!r.stderr.includes('Sensitive data'));
  }
});
test('model options are not read from the host JSON',()=>{
  const data={...JSON.parse(fixture),apple:'/not/a/command',mode:'unique',maxItems:0};
  const r=run(['--role','write'],JSON.stringify(data));
  assert.equal(r.status,0);
  assert.equal(JSON.parse(r.stdout).references.length,2);
});
test('input-bytes counts the wire JSON exactly, including reserved bytes and no newline',()=>{
  const data=JSON.stringify({work:'demo',input:'短文「雪」🙂'});
  for(const format of ['--packet','--compact']){
    const args=['--role','write',format], expected=run(args,data).stdout.trimEnd();
    const bytes=Buffer.byteLength(expected);
    const match=run([...args,'--input-bytes',String(bytes+5),'--reserve-bytes','5'],data);
    assert.equal(match.status,0);
    assert.equal(match.stdout,expected);
    const audit=run([...args,'--explain','--input-bytes',String(bytes+5),'--reserve-bytes','5'],data);
    assert.equal(audit.status,0);
    assert.equal(JSON.parse(audit.stdout).prompt,match.stdout);
    assert.equal(JSON.parse(audit.stdout).usage.used,bytes);
    const over=run([...args,'--input-bytes',String(bytes-1)],data);
    assert.equal(over.status,3);
    assert.equal(over.stdout,'');
    assert.match(over.stderr,/requiredTooLarge 1 bytes/);
    assert(!over.stderr.includes('雪'));
  }
});
test('budget flags validate their dependencies and local explain stays separate',()=>{
  const role=['--role','write'];
  for(const args of [['--reserve-bytes','1'],['--input-bytes','1.5'],['--search-mode','coverage'],
    ['--input-bytes','4','--reserve-bytes','5'],['--search-limit','2','--search-mode','random'],
    ['--input-bytes','512','--packet','--compact','--explain']]){
    const r=run([...role,...args]);
    assert.equal(r.status,1);
    assert.equal(r.stdout,'');
  }
  const args=[...role,'--input-bytes','512','--search-limit','2','--search-mode','coverage'];
  const result=JSON.parse(run([...args,'--explain']).stdout);
  assert(result.ok);
  assert.equal(result.usage.used,Buffer.byteLength(result.prompt));
  assert.equal(result.prompt,run(args).stdout);
  assert.equal(result.packet,undefined);
  const minimal=JSON.stringify({work:'x',input:'q'});
  const small=[...role,'--compact','--input-bytes','13'];
  const explaining=run([...small,'--explain'],minimal);
  assert.equal(explaining.status,0);
  assert.equal(JSON.parse(explaining.stdout).prompt,run(small,minimal).stdout);
  assert.equal(JSON.parse(explaining.stdout).usage.used,13);
  const tooSmall=run([...role,'--compact','--input-bytes','12','--explain'],minimal);
  assert.equal(tooSmall.status,3);
  assert.equal(tooSmall.stdout,'');
  assert.equal(JSON.parse(tooSmall.stderr).usage.shortfall,1);
  const explained=JSON.parse(run([...args,'--compact','--explain']).stdout);
  assert.equal(explained.prompt,run([...args,'--compact']).stdout);
  assert.equal(JSON.parse(explained.prompt).work,undefined);
  const fail=run([...role,'--explain','--input-bytes','0']);
  assert.equal(fail.status,3);
  assert.equal(fail.stdout,'');
  const report=JSON.parse(fail.stderr);
  assert.equal(report.reason,'requiredTooLarge');
  assert.equal(report.judged,0);
  assert(report.reasons.inputBudget>0);
  assert(!fail.stderr.includes('教室'));
});
