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
// Query coverage is an opt-in alternative to ranking every note separately.
// Keep whole words for whitespace-delimited text. In Japanese, script changes
// give us approximate boundaries without a morphological dictionary.
function* pieces(text) {
  const parts=/\p{Script=Han}+|[\p{Script=Katakana}ー]+|\p{Script=Hiragana}+|\p{N}+|(?:(?![\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー])[\p{L}\p{M}])+/gu;
  for(const [s] of text.normalize('NFKC').toLowerCase().matchAll(parts)) {
    const kana=/^\p{Script=Hiragana}/u.test(s);
    if(!kana && !/^[\p{Script=Han}\p{Script=Katakana}ー]/u.test(s)) {
      yield [s,1]; continue;
    }
    const chars=Array.from(s);
    if(kana && chars.length<3) continue;
    if(chars.length===1) yield [s,1];
    for(let i=1;i<chars.length;i++) {
      yield [chars[i-1]+chars[i],kana?0.5:1];
      if(i>1) yield [chars[i-2]+chars[i-1]+chars[i],kana?0.5:1];
    }
  }
}

function coverage(request,candidates,audit,limit) {
  const query=new Map(pieces(request)), df=new Map(), groups=new Map();
  for(const candidate of candidates) {
    const hits=new Set();
    for(const [term] of pieces(candidate.hint.text)) if(query.has(term)) hits.add(term);
    if(!hits.size) {audit.set(candidate.hint.id,'unmatched');continue;}
    for(const term of hits) df.set(term,(df.get(term)??0)+1);
    if(!groups.has(candidate.priority))groups.set(candidate.priority,[]);
    groups.get(candidate.priority).push({candidate,hits});
  }
  const weights=new Map();
  for(const [term,n] of df) weights.set(term,query.get(term)/Math.sqrt(n));
  const result=[];
  // prepare() already groups in precedence order. Ties stay in input order.
  for(const group of groups.values()) {
    while(result.length<limit && weights.size) {
      let best=0, winner;
      for(const row of group) {
        if(row.picked)continue;
        let gain=0;
        for(const term of row.hits) gain+=weights.get(term)??0;
        if(gain>best){best=gain;winner=row;}
      }
      // Require at least the weight of one new, unique content term.
      if(best<1)break;
      result.push(winner.candidate);
      winner.picked=true;
      for(const term of winner.hits) weights.delete(term);
    }
    for(const row of group) if(!row.picked)
      audit.set(row.candidate.hint.id,result.length>=limit?'rank':'weak');
  }
  return result;
}
module.exports={shortlist,coverage};
