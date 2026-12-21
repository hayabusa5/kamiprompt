'use strict';

const {planContext,checkCitations}=require('../src/index.js');
const brief=require('./context.json');

// Only for tasks where references are mandatory. The host owns the plan,
// chooses a fallback and can recheck authorization before showing any answer.
function display(plan,reply){
  const checked=checkCitations(plan,reply);
  if(checked.status==='invalid')throw new Error('Citation check failed: '+checked.reason);
  if(checked.status==='abstain')return '情報不足';
  return checked.text+' ['+checked.evidence.join(', ')+']';
}

if(require.main===module){
  const plan=planContext(brief,'write',{budget:{unit:'bytes',limit:2048}});
  if(!plan.ok)throw new Error(plan.reason);
  if(!plan.referenceBytes)throw new Error('Example needs at least one reference');
  const first=JSON.parse(plan.prompt).references[0];
  // Synthetic model replies. No local or remote model call is made.
  console.log(display(plan,{text:first.text,evidence:[first.id]}));
  console.log(display(plan,{text:'根拠のない断言',evidence:[]}));
}
module.exports={display};
