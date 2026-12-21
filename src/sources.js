'use strict';

// Optional, bounded optimization for applications with an existing field index.
// All candidates pass through the same policy as planContext, before indexing.
const {isDeepStrictEqual}=require('node:util');
const {settings,prepare,readSnapshot}=require('./context.js');
const {fixedPart,fit}=require('./budget.js');
const {copyGroups,missingFrom,requireSources}=require('./citations.js');

const MAX_FREE=12;
const blocked=reason=>({status:'blocked',reason});

function unknownIn(groups,registered){
  const unknown=new Set();
  for(const group of groups)for(const id of group)if(!registered.has(id))unknown.add(id);
  return [...unknown];
}
function noFit(groups,registered){
  const result=blocked('noFit'),unknownIds=unknownIn(groups,registered);
  return unknownIds.length?{...result,unknownIds}:result;
}

// A singleton forces its only possible witness. An ID that appears solely in
// already satisfied groups cannot be essential in any irredundant solution.
function reduce(groups,{candidates,ids,audit}){
  const allowed=new Set(candidates.map(c=>c.hint.id));
  const missing=missingFrom(groups,allowed);
  if(missing){
    // A valid source that cannot fit even by itself is a budget failure.
    // Report genuinely absent fields first if both problems occur together.
    const absent=missing.missing.filter(i=>!groups[i].some(id=>audit.get(id)==='budget'));
    if(!absent.length)return noFit(groups,ids);
    return {status:'missing',missing:absent,unknownIds:unknownIn(absent.map(i=>groups[i]),ids)};
  }
  const filtered=groups.map(g=>new Set(g.filter(id=>allowed.has(id))));
  const forced=new Set();
  for(const g of filtered)if(g.size===1)forced.add(g.values().next().value);
  const rest=filtered.filter(g=>{
    for(const id of g)if(forced.has(id))return false;
    return true;
  });
  const free=new Map();
  for(const g of rest)for(const id of g)if(!free.has(id)){
    if(free.size===MAX_FREE)return blocked('tooManyCandidates');
    free.set(id,1<<free.size);
  }
  const masks=new Set();
  for(const g of rest){
    let bits=0;
    for(const id of g)bits|=free.get(id);
    masks.add(bits);
  }
  const rows=[];
  for(const {hint,size} of candidates){
    if(forced.has(hint.id)||free.has(hint.id))
      rows.push({hint,size,bit:free.get(hint.id)??0});
  }
  return {rows,masks,combinations:1<<free.size};
}

function irredundant(mask,groups){
  let necessary=0;
  for(const choices of groups){
    const included=mask&choices;
    if(!included)return false;
    if((included&(included-1))===0)necessary|=included;
  }
  return necessary===mask;
}

function prefer(a,b){
  if(!b)return true;
  if(a.usage.used!==b.usage.used)return a.usage.used<b.usage.used;
  if(a.indices.length!==b.indices.length)return a.indices.length<b.indices.length;
  for(let i=0;i<a.indices.length;i++){
    if(a.indices[i]!==b.indices[i])return a.indices[i]<b.indices[i];
  }
  return false;
}

function minimum({rows,masks,combinations},fixed,opts){
  let best;
  for(let mask=0;mask<combinations;mask++){
    if(!irredundant(mask,masks))continue;
    const hints=[],indices=[];
    let refBytes=1;
    for(const [i,{hint,size,bit}] of rows.entries()){
      if(bit&&!(bit&mask))continue;
      hints.push(hint);
      indices.push(i);
      refBytes+=1+size; // opening bracket/comma and the last closing bracket
      if(hints.length>opts.maxItems||refBytes>opts.maxBytes)break;
    }
    if(hints.length>opts.maxItems||refBytes>opts.maxBytes)continue;
    // Test the complete serialization once. Token cost can decrease when an
    // item is appended, so rejecting an expensive prefix would be unsound.
    const meter=fit(fixed,opts.budget);
    if(!meter.accepts(hints.slice(0,-1),hints.at(-1),refBytes))continue;
    const trial={...meter.finish(hints),referenceBytes:refBytes,indices,
      sourceIds:hints.map(h=>h.id),reason:'selected'};
    if(prefer(trial,best))best=trial;
  }
  return best;
}

function planSources(brief,role,groups,options){
  const opts=settings(options,false,true);
  if(opts.searchLimit!==undefined)throw new TypeError('Source groups replace search');
  const requirements=copyGroups(groups);
  if(!requirements)return {status:'invalid',reason:'groups'};
  // Preserve the individual byte check *before* duplicate suppression, as in
  // planContext. An oversized copy must not hide a shorter eligible source.
  const policy={...opts,maxItems:Number.MAX_SAFE_INTEGER};
  const snapshot=readSnapshot(()=>brief);
  const initial=prepare(snapshot,role,policy);
  const fixed=fixedPart(initial.packet,opts.budget);
  if(fixed.over)return {...blocked('requiredTooLarge'),usage:{...fixed.usage,
    shortfall:fixed.usage.base-fixed.available}};
  const problem=reduce(requirements,initial);
  if(problem.status)return problem;
  const best=minimum(problem,fixed,opts);
  if(!best)return noFit(requirements,initial.ids);
  // A synchronous callback can take time or mutate state. Recheck expiry and
  // the caller's snapshot after the final measurement, before releasing text.
  const latest=prepare(snapshot,role,policy);
  if(!isDeepStrictEqual(initial.candidates,latest.candidates)||
      !isDeepStrictEqual(snapshot,readSnapshot(()=>brief)))return blocked('stale');
  const guard=requireSources(best,requirements);
  if(guard.status!=='ready')throw new Error('Inconsistent source selection');
  return Object.freeze({...guard,usage:best.usage,sourceIds:best.sourceIds,referenceBytes:best.referenceBytes});
}
module.exports={planSources};
