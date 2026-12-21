// Offline comparison. Rebuild the wire prompts and verify every response
// before emitting the page. Synthetic data is inert and never used as HTML.
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {read} from './cases.mjs';
import {verified as retrieval} from './verify.mjs';
import {verified as ordering} from '../order100/verify.mjs';
import {verified as citation} from '../citations100/verify.mjs';
import {verified as groups} from '../groups100/verify.mjs';
import {verified as alternatives} from '../alternatives100/verify.mjs';

export function dataset(rows){
  const questions=new Map();
  for(const r of rows){
    const {job:{t,method,prompt,ids,calls=[]},response:v}=r;
    if(!questions.has(t.id))questions.set(t.id,{
      id:t.id,kind:t.kind,q:t.brief.input,gold:t.known??t.gold??[],canonical:t.canonical,
      needs:t.needs,notes:t.brief.notes.map(n=>n.text),results:{}});
    const sum=k=>calls.reduce((a,c)=>a+(c[k]??0),0);
    questions.get(t.id).results[method]={
      prompt:r.skipped?undefined:prompt,ids,hits:r.hits,extra:r.extra,exact:r.exact,cited:r.cited,ok:r.ok,
      text:r.shown?r.shown.text:v.text,refs:r.shown?r.shown.evidence:v.evidence,
      documents:t.canonical?ids.length:undefined,choices:r.alternatives,
      raw:r.shown&&v&&v.text!==r.shown.text?v.text:undefined,action:r.shown?.action,
      error:v?.failure,bytes:r.skipped?0:Buffer.byteLength(prompt),bare:r.bare,
      calls:calls.length,failed:calls.filter(c=>c.failure).length,judging:sum('inputTokens'),
      answering:r.skipped?0:v.inputTokens,output:v?.outputTokens
    };
  }
  return [...questions.values()];
}
export const escape=data=>JSON.stringify(data).replaceAll('<','\\u003c');
const integrity=code=>"'sha256-"+createHash('sha256').update(code).digest('base64')+"'";
export async function page(){
  const a=await retrieval(),b=ordering(),c=citation(),d=groups(),e=alternatives();
  const payload=escape({search:dataset(a.rows),order:dataset(b.rows),
    citations:dataset(c.rows.filter(r=>!r.job.method.endsWith('-skip'))),
    groups:dataset(d.rows),alternatives:dataset(e.rows)});
  const code=read('view.js'),css=read('view.css');
  return read('view.html').replace('@@script-hash@@',()=>integrity(code))
    .replace('@@style-hash@@',()=>integrity(css))
    .replace('@@code@@',()=>code).replace('@@styles@@',()=>css).replace('@@data@@',()=>payload);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  process.stdout.write(await page());
