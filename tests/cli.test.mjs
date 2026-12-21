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
