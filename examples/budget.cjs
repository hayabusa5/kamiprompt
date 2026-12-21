'use strict';

// No model calls. This is the boundary at which an app would pass only the
// measured prompt to its chosen provider, keeping audit metadata on the host.
const {planContext}=require('../src/index.js');
const brief=require('./context.json');

function prepare(limit) {
  const result=planContext(brief,'write',{
    budget:{unit:'bytes',limit,reserve:32},
    searchLimit:4,searchMode:'coverage',conflictPolicy:'omit'
  });
  if(!result.ok)return {status:'blocked',shortfall:result.usage.shortfall};
  if(result.reason==='stale')return {status:'retry'};
  return {status:'ready',prompt:result.prompt,remaining:result.usage.remaining};
}
if(require.main===module){
  console.log(prepare(512));
  console.log(prepare(64));
}
module.exports={prepare};
