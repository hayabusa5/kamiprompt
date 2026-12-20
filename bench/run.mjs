import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {makeJobs, modes as baseModes, cases} from './jobs.mjs';
import kp from '../src/kamiprompt.js';

import {referenceJobs, refModes, equalModes} from './references.mjs';
const args = process.argv.slice(2);
const english = args[0] === '--en';
if (english) args.shift();
const matched = args[0] === '--matched';
const refs = matched || args[0] === '--references';
if (refs) args.shift();
const jobs = refs ? referenceJobs(matched,english) : makeJobs(english);
const modes = matched ? equalModes : refs ? refModes : baseModes;
const series = (matched ? 'matched' : refs ? 'references' : 'answers')+(english?'.en':'');
const hash = prompt => createHash('sha256').update(prompt).digest('hex');
const readRows = text => text.trim().split(/\r?\n/).map(line => JSON.parse(line));
const [flag, file, ...extra] = args;
const root = fileURLToPath(new URL('../', import.meta.url));
if (extra.length || ![undefined, '--measure','--replay'].includes(flag) || (flag === '--measure' && file))
  throw new Error('Usage: node bench/run.mjs [--en] [--references | --matched] [--replay [file] | --measure]');

let samples;
if (flag === '--measure') {
  mkdirSync(resolve(root,'output'), {recursive:true});
  const data = execFileSync('swift', ['-module-cache-path','output/swift-cache','bench/measure.swift'], {
    cwd:root, input:JSON.stringify(jobs.map(({id,prompt})=>({id,prompt}))),
    stdio:['pipe','pipe','inherit'], encoding:'utf8', timeout:1800000, maxBuffer:8*1024*1024});
  samples = readRows(data).map((row,i) => ({...row, promptHash:hash(jobs[i].prompt)}));
} else if (flag === '--replay') {
  samples = readRows(readFileSync(file || new URL(series+'.jsonl',import.meta.url),'utf8'));
}
if (samples) {
  assert.equal(samples.length, jobs.length);
  for (const [i,row] of samples.entries()) {
    const job = jobs[i];
    assert.equal(row.id,job.id);
    assert.equal(row.promptHash,hash(job.prompt),'Input changed for '+row.id);
    assert(Number.isSafeInteger(row.inputTokens) && row.inputTokens > 0);
    assert(Number.isSafeInteger(row.outputTokens) && row.outputTokens >= 0);
    assert.equal(typeof row.output, 'string');
    assert(row.seconds>=0 && Number.isFinite(row.seconds));
    if (row.failure !== undefined) {
      assert(typeof row.failure==='string' && row.failure.trim().length);
      assert.equal(row.output,'');
      assert.equal(row.outputTokens,0);
    } else {
      assert(row.output.trim().length && row.outputTokens>0);
    }
    job.result = row;
  }
  if (flag === '--measure') {
    const path = resolve(root,'output',series+'-'+Date.now()+'.jsonl');
    writeFileSync(path,samples.map(r=>JSON.stringify(r)).join('\n')+'\n',{flag:'wx'});
    console.log('Saved',path);
  }
}
function summarize(group) {
  return modes.map(mode => {
    const subset = group.filter(j=>j.mode===mode);
    const sum = fn => subset.reduce((total, j) => total + Number(fn(j)),0);
    const row = {mode, jobs:subset.length, inputBytes:sum(j=>kp.bytes(j.prompt)),
      inputHits:sum(j=>j.expected.filter(word=>j.prompt.includes(word)).length)};
    if (samples) {
      const hit = (j,word) => j.result.output.includes(word);
      const forbiddenHit = j=>j.forbidden.some(w=>hit(j,w));
      Object.assign(row,{
        inputTokens:sum(j=>j.result.inputTokens), outputTokens:sum(j=>j.result.outputTokens),
        failures:sum(j=>Boolean(j.result.failure)),
        fixedHits:sum(j=>j.expected.slice(0,3).filter(w=>hit(j,w)).length),
        roleHits:sum(j=>hit(j,j.expected[3])), allFour:sum(j=>j.expected.every(w=>hit(j,w)) && !forbiddenHit(j)),
        forbiddenHits:sum(forbiddenHit), ...(refs?{
          eligibleSent:sum(j=>j.referenceIds.includes(10)), markerHits:sum(j=>hit(j,j.marker)),
          otherWorkHits:sum(j=>hit(j,j.forbidden[0])), unreviewedHits:sum(j=>hit(j,j.forbidden[1]))
        }:{}), seconds:Math.round(10*sum(j=>j.result.seconds))/10});
    }
    return row;
  });
}
console.log(english?'English fixtures ·':'Japanese fixtures ·',series,cases.length,refs?'cases × 1 role × 2 reference policies':'cases × 3 roles × 4 formats');
for (const [label,rows] of [['Original 12',jobs.filter(x=>x.index<12)],['Additional 6',jobs.filter(x=>x.index>=12)],['All', jobs]]) {
  console.log(label);
  console.table(summarize(rows));
}
if (refs && samples) {
  const paired = cases.map((_, i)=>jobs.filter(j=>j.index===i))
    .filter(pair=>pair.length===2 && pair.every(j=>!j.result.failure));
  const affected = mode=>paired.filter(pair=>{
    const j=pair.find(job=>job.mode===mode);
    return j.forbidden.some(w=>j.result.output.includes(w));
  }).length;
  console.log('Unwanted phrases, only pairs with both answers');
  for (const mode of modes) console.log(mode, affected(mode)+'/'+paired.length);
  console.log('Incomplete pairs',cases.length-paired.length);
}
if (!samples) console.log('No model invoked. Use --replay for the recorded run.');
