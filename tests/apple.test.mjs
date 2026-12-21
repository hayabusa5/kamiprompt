import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {createAppleJudge} = require('../src/apple.js');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kamiprompt-apple-'));
const childSource = mode => `#!/usr/bin/env node
const crypto=require('crypto'); let s='';
const mode=${JSON.stringify(mode)};
if(mode==='epipe') process.exit(0);
process.stdin.setEncoding('utf8'); process.stdin.on('data',x=>s+=x); process.stdin.on('end',()=>{
  if (${JSON.stringify(mode)} === 'slow') return setTimeout(()=>{}, 10000);
  const line=s.trimEnd(), hash=crypto.createHash('sha256').update(line).digest('hex');
  if (${JSON.stringify(mode)} === 'invalid-utf8') return process.stdout.write(Buffer.from([0xc3, 0x28]));
  if (${JSON.stringify(mode)} === 'huge') return process.stdout.write('x'.repeat(1024*1024+1));
  const record={sequence:1,inputHash:${JSON.stringify(mode)}==='bad-hash'?'0'.repeat(64):hash,prompt:'ok',useful:mode!=='no'};
  if(mode==='leak') {record.failure='private record';process.stderr.write('private stderr');}
  if(mode==='string') record.useful='true';
  if(mode==='unknown') record.more=true;
  if(mode==='bad-count') record.inputTokens=-2;
  if(mode==='nonzero') process.exitCode=1;
  process.stdout.write(JSON.stringify(record)+'\\n'+(${JSON.stringify(mode)}==='extra'?'余計な行\\n':''));
});`;
function mock(mode) {
  const file = path.join(temp, `${mode}.js`);
  fs.writeFileSync(file, childSource(mode));
  fs.chmodSync(file, 0o755);
  return file;
}
after(() => fs.rmSync(temp, {recursive: true, force: true}));

test('accepts exactly one valid typed result', async () => {
  const judge = createAppleJudge({executable: mock('ok'), timeoutMs: 1000});
  assert.equal(await judge({request: '雨の例文', memo: '濡れた床'}), true);
});

test('a real negative is distinct from an execution failure', async () => {
  const judge=createAppleJudge({executable:mock('no')});
  assert.equal(await judge({request:'依頼',memo:'メモ'}),false);
  for (const mode of ['leak','string','unknown','bad-count','nonzero']) {
    const bad=createAppleJudge({executable:mock(mode)});
    await assert.rejects(bad({request:'依頼',memo:'メモ'}), {message:'Apple judge failed'});
  }
});

test('rejects hash mismatch, extra output, invalid UTF-8, and excess output', async () => {
  const bad = createAppleJudge({executable: mock('bad-hash'), timeoutMs: 1000});
  const extra = createAppleJudge({executable: mock('extra'), timeoutMs: 1000});
  const invalid = createAppleJudge({executable: mock('invalid-utf8'), timeoutMs: 1000});
  const huge = createAppleJudge({executable: mock('huge'), timeoutMs: 1000});
  await assert.rejects(bad({request: '依頼', memo: 'メモ'}), {message: 'Apple judge failed'});
  await assert.rejects(extra({request: '依頼', memo: 'メモ'}), {message: 'Apple judge failed'});
  await assert.rejects(invalid({request: '依頼', memo: 'メモ'}), {message: 'Apple judge failed'});
  await assert.rejects(huge({request: '依頼', memo: 'メモ'}), {message: 'Apple judge failed'});
});

test('kills a timed out process and honors abort', async () => {
  const judge = createAppleJudge({executable: mock('slow'), timeoutMs: 30});
  await assert.rejects(judge({request: '依頼', memo: 'メモ'}), {message: 'Apple judge failed'});
  const controller = new AbortController();
  const pending = judge({request: '依頼', memo: 'メモ'}, {signal: controller.signal});
  controller.abort();
  await assert.rejects(pending, {message: 'Apple judge failed'});
});

test('rejects a process that closes its stdin early', async () => {
  const judge = createAppleJudge({executable: mock('epipe'), timeoutMs: 1000});
  await assert.rejects(judge({request: '依頼', memo: 'a'.repeat(480*1024)}), {message: 'Apple judge failed'});
});

test('rejects an invalid signal before spawning', async () => {
  const judge = createAppleJudge({executable: mock('ok'), timeoutMs: 1000});
  await assert.rejects(judge({request: '依頼', memo: 'メモ'}, {signal: {aborted: false}}),
    {message: 'Apple judge failed'});
});

test('requires an absolute executable path', () => {
  assert.throws(() => createAppleJudge({executable: 'swift'}), /absolute path/);
});
