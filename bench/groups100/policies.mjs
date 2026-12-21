// The free-text control uses only the wire input. The field-based policy
// requires a trusted list of columns already available to the application.
import {checkCitations,requireSources} from '../../src/index.js';

export function columns(wanted,catalog,omit=false) {
  return wanted.map(field=>catalog.flatMap(({id,fields})=>
    (!omit||id!==5)&&fields.includes(field)?[id]:[]));
}
function bigrams(text){
  const set=new Set();
  for(const s of text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]){
    const chars=Array.from(s);
    for(let i=1;i<chars.length;i++)set.add(chars[i-1]+chars[i]);
  }
  return set;
}
export function infer(prompt){
  const {input,references=[]}=JSON.parse(prompt);
  const pieces=input.split(/(?:[、，,？?]|(?<=[\p{Script=Han}\p{Script=Katakana}ー])と(?=[\p{Script=Han}\p{Script=Katakana}ー]))+/u)
    .map(s=>s.trim()).filter(s=>s.length>1);
  if(pieces.length<2)return null;
  const notes=references.map(n=>({id:n.id,words:bigrams(n.text)}));
  return pieces.map(piece=>{
    const key=bigrams(piece);
    return notes.filter(n=>[...key].some(k=>n.words.has(k))).map(n=>n.id);
  });
}
export function policy(name,plan,wanted,catalog){
  if(!plan.ok||!['selected','none'].includes(plan.reason))return {status:'invalid',reason:'plan'};
  const fallback={status:'ready',prompt:plan.prompt,check:answer=>checkCitations(plan,answer)};
  if(name==='plain')return fallback;
  if(name==='split'){
    const groups=infer(plan.prompt);
    return groups?requireSources(plan,groups):fallback;
  }
  if(name==='count'){
    if((JSON.parse(plan.prompt).references??[]).length<wanted.length)return {status:'missing'};
    return {...fallback,check:answer=>{
      const v=fallback.check(answer);
      return v.status==='cited'&&v.evidence.length<wanted.length?{status:'missing'}:v;
    }};
  }
  if(name==='fields'||name==='drop')return requireSources(plan,columns(wanted,catalog,name==='drop'));
  throw Error('Unknown source policy');
}
