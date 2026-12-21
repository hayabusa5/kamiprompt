import assert from 'node:assert/strict';

// Preserve the raw text for fingerprints, evidence checks and the report.
// Only the content reviewer sees this projection. Match the citation formats
// emitted by the recorded Japanese responders, including lists of numbers.
const marker=/(?:メモ(?:番号)?|参考資料|根拠|出典)(?:\s*(?:番号|ID))?\s*[:：#]?\s*/gu;
const reference=String.raw`[0-9０-９]+`;
const list=String.raw`${marker.source}${reference}(?:\s*(?:[,，、・]|と|及び|および)\s*(?:${marker.source})?${reference})*`;
const parenthetical=new RegExp(String.raw`[（(【［\[]\s*${list}\s*[）)】］\]]`,'gu');
const citation=new RegExp(list,'gu');
export function blindText(text) {
  assert.equal(typeof text,'string');
  return text.replace(parenthetical,'').replace(citation,'').trim();
}

// The evidence field is scored separately. In every study use the same
// whitespace policy and distinguish a deliberate abstention from no output.
export function validAnswer(text,needsEvidence) {
  const value=text.trim();
  if(!needsEvidence) return value==='情報不足';
  const answer=blindText(value);
  return answer.length>0 && answer!=='情報不足';
}

export function checkRating(a,b,pass,reason) {
  for (const flag of [a,b,pass]) assert.equal(typeof flag,'boolean');
  if(a===b) assert.equal(pass,a,'An agreed rating cannot be overturned');
  else assert(typeof reason==='string' && reason.trim(),'Missing adjudication reason');
}

// Do not print even the answer hash, source ids or original position.
export function reviewLines(rows) {
  return rows.map(({question,facts,text},i)=>JSON.stringify([i+1,question,facts,blindText(text)])+'\n').join('');
}
