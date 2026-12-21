'use strict';

// Local candidate retrieval, only after all permission checks. Matching is over
// adjacent characters so Japanese text doesn't need a separately installed
// tokenizer. Keep the original text intact for the judge and the next model.
function* terms(text, single) {
  for (const part of text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]) {
    const chars=Array.from(part);
    for(let i=0;i<chars.length;i++) {
      if(single) yield chars[i];
      if(i>0) yield chars[i-1]+chars[i];
      if(i>1) yield chars[i-2]+chars[i-1]+chars[i];
    }
  }
}

function shortlist(request,candidates,audit,limit) {
  if(!candidates.length) return [];
  let single=false, tokens=new Set(terms(request,false));
  if(!tokens.size) {
    single=true;
    tokens=new Set(terms(request,true));
  }
  const df=new Map(), matches=[];
  let total=0;
  for(const candidate of candidates) {
    const tf=new Map();
    let length=0;
    for(const term of terms(candidate.hint.text,single)) {
      length++;
      if(tokens.has(term)) tf.set(term,(tf.get(term)??0)+1);
    }
    total+=length;
    if(!tf.size) {
      audit.set(candidate.hint.id,'unmatched');
      continue;
    }
    for (const term of tf.keys()) df.set(term,(df.get(term)??0)+1);
    matches.push({candidate,tf,length});
  }
  if(!matches.length) return [];
  const count=candidates.length, mean=total/count;
  for(const row of matches) {
    const k=1.2*(0.25+0.75*row.length/mean);
    let score=0;
    for(const [term,freq] of row.tf) {
      const n=df.get(term);
      const weight=Math.log1p((count-n+0.5)/(n+0.5));
      score+=weight*2.2*freq/(freq+k);
    }
    row.score=score;
  }
  // Host priority survives sorting. Stable sort preserves registration order
  // for ties within a priority class.
  matches.sort((x,y)=>x.candidate.priority-y.candidate.priority||y.score-x.score);
  const result=[];
  for (const {candidate} of matches) {
    if(result.length<limit) result.push(candidate);
    else audit.set(candidate.hint.id,'rank');
  }
  return result;
}
module.exports={shortlist};
