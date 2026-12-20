import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import kp from '../src/kamiprompt.js';

export const cases = JSON.parse(readFileSync(new URL('cases.json', import.meta.url), 'utf8'));
export const modes = ['full', 'routed', 'shared', 'labeled'];
export const englishCases = JSON.parse(readFileSync(new URL('cases.en.json', import.meta.url), 'utf8'));
assert.equal(cases.length,englishCases.length);
const focus = ['語彙', '検討点', '補足'];
const task = ['入力の続きを一つ予測し、語彙を使う', '検討点への解決策を一つ提案する', '補足を反映し、全体を一つの指示にまとめる'];

export function fixture(i, english=false) {
  const [work, goal, input, a, b, chosen, rejected, unused, v, q, s] = (english ? englishCases : cases)[i];
  return kp.start({work, version:3, goal, input,
    required:[{id:1, key:'条件1', value:a}, {id:2, key:'条件2', value:b}],
    choices:[{id:3, key:'手段', value:rejected}, {id:4, key:'手段', value:chosen}, {id:5, key:'別案', value:unused}],
    adopted:[3,4], rejected:[3], vocabulary:[v], questions:[q], supplement:s,
    history:english ? ['Initial request — '+input, 'Options — '+[rejected,chosen,unused].join(', '),
      'Provisionally selected '+rejected+', then rejected it after review.', 'Currently selected '+chosen+'.'] :
      ['最初の相談　'+input,'比較したい案　'+rejected+'、'+chosen+'、'+unused,
      '変更前は'+rejected+'を仮採用。確認して却下した。','現時点では'+chosen+'を採用した。']});
}

function values(p,english) {
  if (english) return {project:p.work, revision:p.version, goal:p.goal, required:p.required.map(x=>x.value),
    selected:p.selected.map(x=>x.value), input:p.input, vocabulary:p.vocabulary, questions:p.questions, supplement:p.supplement};
  return {作品:p.work, 版:p.version, 目的:p.goal, 必須:p.required.map(x=>x.value),
    採用:p.selected.map(x=>x.value), 発話:p.input, 語彙:p.vocabulary, 検討点:p.questions, 補足:p.supplement};
}

export function makeJobs(english=false) {
  const rows = english ? englishCases : cases;
  const jobs = [];
  for (const [i, example] of rows.entries()) {
    const state = fixture(i, english);
    const [, , , a,b,c,d,e,...needs] = example;
    assert.deepEqual(kp.complete(state).parts.map(x=>x.value), [a,b,c]);
    for (const [j, role] of kp.roles.entries()) {
      const expected = [a,b,c,needs[j]], forbidden = [d,e];
      const packet = kp.project(state,role);
      const routed = values(packet,english);
      const shared = english ? {...routed, vocabulary:undefined, questions:undefined, supplement:undefined}
        : {...routed, 語彙:undefined, 検討点:undefined, 補足:undefined};
      const all = values({...state,selected:packet.selected},english);
      const full = english ? {...all,rejected:[d],unselected:[e],history:state.history}
        : {...all, 却下:[d], 未選択:[e], 履歴:state.history};
      const data = {full, routed, shared, labeled:routed};
      const base = english ? 'You are preparing a creative brief in English. ' : '制作の担当者です。依頼の内容を日本語で整理します。';
      const common = english ? 'Keep each phrase in required, selected and '+kp.fields[role]+' exactly as written. Do not mention unselected, rejected or past options. '
        : '必須と採用、'+focus[j]+'の各語句をそのまま残してください。未選択、却下、過去の候補は書かないでください。';
      const request = english ? 'Do not invent missing information. '+[
        'Predict one continuation using the vocabulary.', 'Suggest one solution to the issue in questions.',
        'Combine the brief into one instruction incorporating the supplement.'
      ][j]+' Write only the body in about 45 words.\n' : '不足した情報を作らず、'+task[j]+'。100字程度で本文だけを書いてください。\n';
      // The new arm has the same input fields. Separate fixed text from the proposed contribution.
      const layout = english ? 'Write required and selected verbatim on the first line, then your contribution on the next line. '
        : '最初の行に必須と採用を原文のまま並べ、次の行に担当の提案を書きます。';
      for (let n=0; n<modes.length; n++) {
        const mode = modes[(i+j+n)%modes.length];
        const prompt = base + common + (mode==='labeled' ? layout : '') + request + JSON.stringify(data[mode]);
        jobs.push({id:[i,role,mode].join('-'), index:i, role, mode, prompt, expected, forbidden});
      }
    }
  }
  return jobs;
}
