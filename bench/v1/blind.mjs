// Keep the raw answer and case key in score.mjs. Only the readers' copy
// masks numeric references that the model repeated in prose.
import {blind,evaluate} from './score.mjs';
import {pathToFileURL} from 'node:url';

export const mask=s=>s.replace(/メモ(?:の)?(?:番号)?[ \t:：]*[0-9０-９]+/gu,'メモ■');
export const ballot=rows=>blind(rows).map(({no,q,notes,text})=>({no,q,notes,text:mask(text)}));
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(ballot(await evaluate('holdout')).map(r=>JSON.stringify(r)).join('\n'));
