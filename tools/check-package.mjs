#!/usr/bin/env node
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve, isAbsolute, posix} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const temp = mkdtempSync(join(tmpdir(), 'kamiprompt-package-'));
const cache = join(temp, 'npm-cache');
const packed = join(temp, 'packed');
const app = join(temp, 'app');
const unpacked = join(temp, 'unpacked');
mkdirSync(packed, {recursive: true});
mkdirSync(app, {recursive: true});
mkdirSync(unpacked, {recursive: true});
const env = {...process.env, npm_config_cache: cache, npm_config_offline: 'true',
  npm_config_update_notifier: 'false', npm_config_ignore_scripts: 'true'};
const run = (command, args, cwd = root, extra = {}) => {
  const result = spawnSync(command, args, {cwd, env: {...env, ...extra}, encoding: 'utf8'});
  if (result.error || result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed\n${result.stderr || result.stdout || result.error?.message || ''}`);
  }
  return result.stdout;
};
const check = (condition, message) => assert.ok(condition, message);

try {
  assert.equal(pkg.name,'kamiprompt');
  assert.equal(pkg.private,true);
  assert.deepEqual(pkg.dependencies??{},{});
  assert.deepEqual(pkg.optionalDependencies??{},{});
  assert.deepEqual(pkg.peerDependencies??{},{});
  assert.match(pkg.version,/^1\.\d+\.\d+$/);
  const output = run('npm', ['pack', '--offline', '--ignore-scripts', '--pack-destination', packed]);
  const file = output.trim().split(/\r?\n/).at(-1);
  check(file && file.endsWith('.tgz'), 'npm pack did not return a tgz');
  const tgz = join(packed, file);
  const entries = execFileSync('tar', ['-tzf', tgz], {encoding: 'utf8'}).trim().split(/\r?\n/).filter(Boolean);
  const forbidden = /(?:^|\/)(?:\.git|node_modules|tests?|bench|formal|demo|tools)(?:\/|$)|(?:^|\/)[.]{2}(?:\/|$)/;
  for (const entry of entries) {
    check(!entry.startsWith('/') && !forbidden.test(entry), `forbidden package entry: ${entry}`);
  }
  execFileSync('tar', ['-xzf', tgz, '-C', unpacked]);
  const scan = directory => {
    for (const entry of readdirSync(directory, {withFileTypes: true})) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) scan(path);
      else {
        const text = readFileSync(path, 'utf8');
        check(!/(?:\/Users\/|\/home\/|\/private\/var\/|[A-Za-z]:\\\\Users\\\\)/.test(text),
          `local absolute path in package: ${entry.name}`);
      }
    }
  };
  scan(unpacked);
  const shipped=entries.map(x=>x.replace(/^package\//,''));
  for(const file of [...pkg.files.filter(s=>s.includes('.')),pkg.main.slice(2),
      pkg.types.slice(2),pkg.bin.kamiprompt,'apple/VerifyMemo.swift'])
    check(shipped.includes(file),'missing shipped file: '+file);
  for(const file of shipped.filter(f=>f.endsWith('.md'))){
    const markdown=readFileSync(join(unpacked,'package',file),'utf8');
    if (/^README/.test(file)) {
      assert.equal(markdown.split('\n')[0],'# KamiPrompt '+pkg.version);
      check(markdown.includes(pkg.name+'-'+pkg.version+'.tgz'),'README archive version drift');
    }
    for(const [,link] of markdown.matchAll(/\]\(([^)\s]+)\)/g)){
      if(/^(?:#|https?:|mailto:)/.test(link))continue;
      const target=posix.join(posix.dirname(file),link.split('#')[0]);
      check(shipped.includes(target),file+' points outside the package: '+link);
    }
  }
  const top = new Set(entries.map(entry => entry.split('/')[1]).filter(Boolean));
  for (const expected of ['src', 'bin', 'README.ja.md', 'README.md', 'docs', 'apple', 'examples', 'claude-code'])
    check(top.has(expected), `missing package entry: ${expected}`);

  run('npm', ['init', '-y', '--silent'], app);
  run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', tgz], app);

  if (process.platform!=='win32') {
    const install='node_modules/kamiprompt/claude-code/install.cjs';
    run('node',[install,'--project'],app);
    run('node',[install,'--project','--check'],app);
    const demo=run('node',['.claude/skills/kamiprompt/claude-code/plan.cjs','見本'],app);
    assert.deepEqual(JSON.parse(demo).references.map(r=>r.id),[1]);
    assert(!demo.includes('夕凪公園') && !demo.includes('月見広場'));
  }

  const cjs = `const kp=require('kamiprompt');
if(typeof kp.packContext!=='function') throw Error('CJS packContext missing');
const r=kp.packContext({work:'x',input:'q'},'write');
if(r.prompt !== JSON.stringify({input:'q'})) throw Error('CJS compact contract failed');
process.stdout.write('cjs-ok\\n');`;
  writeFileSync(join(app, 'check.cjs'), cjs);
  check(run('node', ['check.cjs'], app).trim() === 'cjs-ok', 'CJS check failed');

  const esm = `import {packContext} from 'kamiprompt';
const r=packContext({work:'x',input:'q'},'write');
if(r.prompt !== JSON.stringify({input:'q'})) throw Error('ESM compact contract failed');
console.log('esm-ok');`;
  writeFileSync(join(app, 'check.mjs'), esm);
  check(run('node', ['check.mjs'], app).trim() === 'esm-ok', 'ESM check failed');

  const input = JSON.stringify({work: 'x', input: 'q'}) + '\n';
  const cli = spawnSync('node', ['node_modules/kamiprompt/bin/kamiprompt.cjs', '--role', 'write', '--compact'], {
    cwd: app, env, input, encoding: 'utf8'
  });
  check(cli.status === 0 && cli.stdout.trim() === JSON.stringify({input: 'q'}), 'CLI compact contract failed');
  check(!cli.stderr, 'CLI wrote unexpected stderr');

  const esm1 = `import {planContext, selectPlan, createMemory, checkCitations, requireSources, planSources} from 'kamiprompt';
if(typeof planContext!=='function'||typeof selectPlan!=='function') throw Error('1.0 API missing');
const r=planContext({work:'x',input:'q'},'write',{format:'compact',budget:{unit:'bytes',limit:200}});
if(!r.ok||r.prompt!==JSON.stringify({input:'q'})) throw Error('1.0 compact contract failed');
if(checkCitations(r,{text:'unverified',evidence:[]}).status!=='abstain')throw Error('citation check failed');
if(requireSources(r,[[1]]).status!=='missing')throw Error('missing source was sent');
if(planSources({work:'x',input:'q'},'write',[[1]],{budget:{unit:'bytes',limit:80}}).status!=='missing')throw Error('unknown source was sent');
const m=createMemory();
if(!m.apply(0,[{op:'put',note:{id:1,text:'memo'}}]).applied)throw Error('batch failed');
const z=await selectPlan(()=>({work:'x',input:'q'}),'write',()=>true,{budget:{unit:'bytes',limit:0}});
if(z.ok||'prompt' in z||z.reason!=='requiredTooLarge')throw Error('over-budget contract failed');
console.log('1.0-ok');`;
  writeFileSync(join(app, 'check-1.mjs'), esm1);
  check(run('node', ['check-1.mjs'], app).trim() === '1.0-ok', '1.0 API check failed');
  for(const example of ['budget','sources','citations','context','memory','shifts','handoff']){
    run('node',['node_modules/kamiprompt/examples/'+example+'.cjs'],app);
  }
  const bin=join(app,'node_modules','.bin',process.platform==='win32'?'kamiprompt.cmd':'kamiprompt');
  if(process.platform!=='win32'){
    const r=spawnSync(bin,['--role','write','--compact','--input-bytes','13'],{cwd:app,env,input,encoding:'utf8'});
    check(r.status===0 && r.stdout===JSON.stringify({input:'q'}),'installed binary returned a different wire string');
  }

  const tsc = process.argv[2] === '--tsc' ? process.argv[3] : undefined;
  if (tsc) {
    check(isAbsolute(tsc), '--tsc requires an absolute executable path');
    const source = readFileSync(join(root, 'tests', 'typecheck.ts'), 'utf8')
      .replaceAll("'../src/index.js'", "'kamiprompt'");
    writeFileSync(join(app, 'typecheck.ts'), source);
    run(process.execPath,[tsc,'--noEmit','--strict','--exactOptionalPropertyTypes','--target','ES2022','--module','Node16','--moduleResolution','Node16','typecheck.ts'],app);
    writeFileSync(join(app,'consumer.mts'),
      "import {planContext} from 'kamiprompt';\nconst r=planContext({work:'x',input:'q'},'write',{budget:{unit:'bytes',limit:5}});\nif (!r.ok) r.usage.shortfall;\n");
    run(process.execPath,[tsc,'--noEmit','--strict','--exactOptionalPropertyTypes','--target','ES2022','--module','NodeNext','--moduleResolution','NodeNext','consumer.mts'],app);
    console.log('typescript-ok');
  }
  console.log(`package ${pkg.name}@${pkg.version} offline checks passed`);
} finally {
  rmSync(temp, {recursive: true, force: true});
}
