import {sha, read} from './plan.mjs';
import {selections, answerPlan, counterPlan} from './records.mjs';

const sel=selections();
const texts = mode => (mode==='--respond'?answerPlan(sel).map(job=>job.body):counterPlan(sel)).join('\n')+'\n';
const mode=process.argv[2];
if(mode==='--plan') {
  const files=['Respond.swift','answer-protocol.md','observed.jsonl','records.mjs','stages.mjs'];
  console.log(JSON.stringify({files:Object.fromEntries(files.map(f=>[f,sha(read(f))])),
    answerStream:sha(texts('--respond')),counterStream:sha(texts('--count'))},null,2));
} else if (mode==='--respond' || mode==='--count') {
  process.stdout.write(texts(mode));
} else throw Error('Use --respond, --count or --plan');
