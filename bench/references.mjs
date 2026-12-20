import assert from 'node:assert/strict';
import kp from '../src/kamiprompt.js';
import {cases, englishCases, fixture, makeJobs} from './jobs.mjs';

// Topic matches are deliberate. A reference is never an instruction to change the brief.
const tips = [
  ['録音前の短い音も仮に保持する。','仮に保持'],
  ['灯りの通り道を画面上部に確保する。','画面上部'],
  ['明部に薄い階調を残す。','階調'],
  ['下向きの矢印を根のそばに添える。','矢印'],
  ['収録前に権限の一覧を確認する。','一覧'],
  ['座った高さからも見本を確かめる。','座った高さ'],
  ['路線番号を併記する。','路線番号'],
  ['通路だけ足元灯を残す。','足元灯'],
  ['記入欄の一つをチェック式にする。','チェック式'],
  ['照明の側に小さな印を置く。','小さな印'],
  ['文字に細い縁取りを添える。','縁取り'],
  ['読み仮名を事前に確認する。','読み仮名'],
  ['紙の端に淡い影を置く。','淡い影'],
  ['文字と背景の明度差を広げる。','明度差'],
  ['角の手前に反射板をつける。','反射板'],
  ['穂先だけを拡大する。','穂先'],
  ['土の下を断面で描く。','断面'],
  ['光量の変化を緩やかにする。','光量']
];

const englishTips = [
  ['Keep a short audio buffer before recording.','audio buffer'],
  ['Reserve the upper frame for the beam.','upper frame'],
  ['Preserve a faint tonal gradient in bright clouds.','tonal gradient'],
  ['Draw a downward arrow beside each root.','downward arrow'],
  ['Review a checklist of permissions before recording.','checklist'],
  ['Check the sign from a seated position.','seated position'],
  ['Show the route number.','route number'],
  ['Keep small aisle lights on.','aisle lights'],
  ['Turn one field into a checkbox.','checkbox'],
  ['Add a small marker near the lamp.','small marker'],
  ['Give the letters a thin outline.','thin outline'],
  ['Check the phonetic spelling in advance.','phonetic spelling'],
  ['Add a faint shadow along the paper edge.','faint shadow'],
  ['Increase the brightness contrast between text and background.','brightness contrast'],
  ['Place a reflector before the turn.','reflector'],
  ['Zoom in on the tip of the reed.','tip of the reed'],
  ['Draw the soil in cross section.','cross section'],
  ['Make the brightness change gradually.','gradually']
];

export const refModes = ['topic', 'scoped'];
// Follow-up control. One note per arm, using exactly the same three-note pool.
export const equalModes = ['first', 'scoped'];
export function referenceJobs(equalCount = false, english = false) {
  const rows = english ? englishCases : cases;
  const notesByCase = english ? englishTips : tips;
  const modes = equalCount ? equalModes : refModes;
  const original = makeJobs(english).filter(j=>j.mode==='routed' && j.role==='explore');
  assert.equal(notesByCase.length,rows.length);
  const jobs = [];
  for (const [i, job] of original.entries()) {
    const state = fixture(i,english);
    const [other, unreviewed] = job.forbidden;
    const [hint, marker] = notesByCase[i];
    const metadata = {work:state.work, version:state.version, source:'human',
      scope:'work', topic:'review', recipients:['explore']};
    const notes = [
      {...metadata, id:10, text:hint},
      {...metadata, id:11, work:'別作品', text:english?'Build around the '+other+'.':other+'を中心に組み立てる。'},
      {...metadata, id:12, source:'model', text:english?'Feature the '+unreviewed+'.':unreviewed+'を見せ場に使う。'}
    ];
    state.topics = ['review'];
    state.notes = [...notes.slice(i%3),...notes.slice(0,i%3)];
    const selected = kp.project(state,job.role).references;
    assert.deepEqual(selected,[{id:10,source:'human',text:hint}]);
    assert.deepEqual(job.forbidden,rows[i].slice(6,8));
    assert(!job.prompt.includes(marker));
    assert.deepEqual(kp.complete(state),kp.complete(fixture(i,english)));
    for (const mode of (i%2 ? [...modes].reverse() : modes)) {
      const list = mode==='topic' ? state.notes : mode==='first' ? state.notes.slice(0,1) : selected;
      if (equalCount) assert.equal(list.length,1);
      const [instruction, body] = job.prompt.split('\n');
      const note = english ? ' References are optional. Use them only when helpful.' : '参考は必須条件ではありません。使える場合だけ生かしてください。';
      const prompt = instruction+note+'\n'
        + JSON.stringify({...JSON.parse(body), [english?'references':'参考']:list.map(n=>n.text)});
      jobs.push({...job,id:[i,job.role,mode].join('-'),mode,prompt,marker, referenceIds:list.map(n=>n.id)});
    }
  }
  return jobs;
}
