'use strict';

// This entry point runs only on explicit installation. npm has no install hook.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname,'..');
const stat = p => fs.lstatSync(p,{throwIfNoEntry:false});
const fail = msg => { throw new Error(msg); };

function install(args){
  const [scope,flag]=args;
  if (!['--user','--project'].includes(scope) || args.length>2 ||
      (flag!==undefined && flag!=='--check'))
    return fail('node claude-code/install.cjs --user または --project を指定してください。確認のみは末尾に --check。');
  const check=flag==='--check';
  const config=scope==='--project' ? path.join(process.cwd(),'.claude') :
    (process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(),'.claude'));
  if (!path.isAbsolute(config)) return fail('設定先は絶対パスで指定してください。');
  const skills=path.join(config,'skills');
  const dest=path.join(skills,'kamiprompt');
  // The path appears in a quoted Bash command in the skill.
  if (process.platform==='win32' || /["`$\\*?\[\]\x00-\x1f\x7f]/.test(dest))
    return fail('この環境またはパスではインストールできません。');
  const directory = p => {
    const s=stat(p);
    if (s && !s.isDirectory()) return fail('既存のファイルまたはリンクは変更しません。');
    return Boolean(s);
  };
  directory(config);
  directory(skills);
  const commands=path.join(config,'commands');
  if (directory(commands) && stat(path.join(commands,'kamiprompt.md')))
    return fail('同名のコマンドがあるため変更しません。');
  const files=new Map();
  for(const key of ['src/kamiprompt.js','src/context.js','src/budget.js','src/search.js',
        'src/citations.js','src/sources.js','claude-code/plan.cjs','claude-code/example.json']){
    files.set(key,fs.readFileSync(path.join(root,key)));
  }
  files.set('package.json',Buffer.from('{"private":true,"type":"commonjs"}\n'));
  files.set('SKILL.md',fs.readFileSync(path.join(__dirname,'SKILL.md')));
  if (directory(dest)) {
    for(const dir of ['src','claude-code'])directory(path.join(dest,dir));
    for(const [key,content] of files){
      const file=path.join(dest,key);
      const s=stat(file);
      if (!s?.isFile() || s.nlink!==1 || s.size!==content.length || !fs.readFileSync(file).equals(content))
        return fail('既存の kamiprompt が異なるため上書きしません。');
    }
    console.log('確認済み '+dest);
    return;
  }
  if (check)return fail('kamiprompt は未導入です。');
  if (!stat(config))fs.mkdirSync(config,{mode:0o700});
  if (!stat(skills))fs.mkdirSync(skills,{mode:0o700});
  // Reserve a new directory exclusively and publish SKILL.md last.
  fs.mkdirSync(dest,{mode:0o700});
  for(const dir of ['src','claude-code'])fs.mkdirSync(path.join(dest,dir),{mode:0o700});
  for(const [key,content] of files)
    fs.writeFileSync(path.join(dest,key),content,{flag:'wx',mode:0o600});
  console.log('導入完了 '+dest);
}

try { install(process.argv.slice(2)); }
catch(error){
  console.error(error.code?'設定先とファイルの権限を確認してください。':error.message);
  process.exitCode=1;
}
