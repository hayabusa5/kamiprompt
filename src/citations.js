'use strict';

// This checks the link to the sent IDs only. The host must keep the actual
// request plan, renew authorization and evaluate the meaning of the answer.
const {bytes}=require('./kamiprompt.js');
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const validId=id=>Number.isSafeInteger(id)||(typeof id==='string'&&id.trim().length>0);
const invalid=reason=>({status:'invalid',reason});

function sentIds(plan) {
  if(!record(plan)||plan.ok!==true||typeof plan.prompt!=='string'||
     !['selected','none'].includes(plan.reason))return null;
  let packet;
  try {packet=JSON.parse(plan.prompt);} catch {return null;}
  if(!record(packet)||typeof packet.input!=='string'||!packet.input.trim())return null;
  if(plan.reason==='none'){
    return plan.referenceBytes===0&&!Object.hasOwn(packet,'references')?new Set():null;
  }
  const refs=packet.references;
  if(!Array.isArray(refs)||!refs.length||bytes(refs)!==plan.referenceBytes)return null;
  const ids=new Set();
  for(const ref of refs){
    if(!record(ref)||!validId(ref.id)||ids.has(ref.id))return null;
    ids.add(ref.id);
  }
  return ids;
}

function checkCitations(plan,answer){
  const allowed=sentIds(plan);
  if(!allowed)return invalid('plan');
  return validate(allowed,answer);
}

function validate(allowed,answer){
  if(!record(answer)||!Object.hasOwn(answer,'text')||!Object.hasOwn(answer,'evidence')||
     Object.keys(answer).length!==2)return invalid('answer');
  const {text,evidence}=answer;
  if(typeof text!=='string'||!text.trim()||!Array.isArray(evidence))return invalid('answer');
  if(!evidence.length)return {status:'abstain'};
  const cited=new Set();
  for(const id of evidence){
    if(!validId(id))return invalid('answer');
    if(!allowed.has(id))return invalid('unknown');
    if(cited.has(id))return invalid('duplicate');
    cited.add(id);
  }
  return {status:'cited',text,evidence:[...cited]};
}

// All groups are required, with alternatives inside each group. One source
// can cover more than one requirement. Neither group IDs nor missing indexes
// belong in the prompt. Never broaden the set of already authorized sources.
function missingFrom(groups,ids){
  const missing=[];
  groups.forEach((group,i)=>{
    if(!group.some(id=>ids.has(id)))missing.push(i);
  });
  return missing.length?{status:'missing',missing}:null;
}

function copyGroups(groups){
  if(!Array.isArray(groups)||!groups.length)return null;
  const requirements=[];
  for(const group of groups){
    if(!Array.isArray(group))return null;
    const alternatives=[];
    for(const id of group){
      if(!validId(id))return null;
      alternatives.push(id);
    }
    requirements.push(alternatives);
  }
  return requirements;
}

function requireSources(plan,groups){
  if(!record(plan))return invalid('plan');
  const {ok,reason,prompt,referenceBytes}=plan;
  const allowed=sentIds({ok,reason,prompt,referenceBytes});
  if(!allowed)return invalid('plan');
  const checked=copyGroups(groups);
  if(!checked)return invalid('groups');
  const requirements=checked.map(g=>g.filter(id=>allowed.has(id)));
  const gap=missingFrom(requirements,allowed);
  if(gap)return gap;
  return Object.freeze({status:'ready',prompt,check(answer){
    const result=validate(allowed,answer);
    if(result.status!=='cited')return result;
    return missingFrom(requirements,new Set(result.evidence))??result;
  }});
}

module.exports={checkCitations,requireSources,copyGroups,missingFrom};
