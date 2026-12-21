'use strict';

// Count only the exact wire representation chosen by the caller. A token
// counter is trusted application code: local, synchronous, pure and stable.
const {bytes}=require('./kamiprompt.js');
const natural=n=>Number.isSafeInteger(n) && n>=0;
const own=(o,k)=>Object.hasOwn(o,k);
const field=',"references":';
const fieldBytes=bytes(field);
function budgetOf(budget,format='compact'){
  if(!budget || typeof budget!=='object' || Array.isArray(budget) ||
    !own(budget,'limit') || !own(budget,'unit') ||
    !['compact','packet'].includes(format)) throw new TypeError('Expected a budget and a valid format');
  const {limit,unit}=budget;
  const supplied=own(budget,'reserve')?budget.reserve:undefined;
  const reserve=supplied===undefined?0:supplied;
  if(!natural(limit)||!natural(reserve)||reserve>limit) throw new RangeError('Invalid input limit or reserve');
  const keys=['unit','limit','reserve','countTokens'];
  let count;
  if(unit==='tokens'){
    count=budget.countTokens;
    if(!own(budget,'countTokens') || typeof count!=='function')
      throw new TypeError('A local token counter is required');
  }else if(unit!=='bytes')throw new RangeError('Expected bytes or tokens');
  else if(own(budget,'countTokens')&&budget.countTokens!==undefined)
    throw new TypeError('Byte measurement cannot be overridden');
  if(Object.keys(budget).some(k=>!keys.includes(k)))throw new TypeError('Unknown budget option');
  return {format,unit,limit,reserve,count};
}

function compact(packet){
  const {work,version,...body}=packet;
  if(body.goal===body.input)delete body.goal;
  for(const key of ['required','selected'])if(!body[key].length)delete body[key];
  return JSON.stringify(body);
}

function measure(count,prompt){
  const cost=count(prompt);
  if(!natural(cost)){
    // Prevent an accidental async counter's rejection from escaping to the host.
    if(cost instanceof Promise)cost.catch(()=>{});
    throw new TypeError('Expected a synchronous, nonnegative, safe integer token count');
  }
  return cost;
}

// The fixed JSON projection is computed before optional model work. When it
// cannot fit there must be no sendable partial prompt, even if a future token
// merge could in theory make the input shorter.
function fixedPart(packet,settings){
  const {format,unit,limit,reserve,count}=settings;
  const baseText=format==='packet'?JSON.stringify(packet):compact(packet);
  const base=count?measure(count,baseText):bytes(baseText);
  const available=limit-reserve;
  return {baseText,available,usage:{unit,limit,reserve,base},over:base>available};
}

// The byte path is linear in the output plus candidate lengths. A tokenizer
// can merge across field boundaries so the token path measures each trial.
function fit(fixed,settings){
  const {baseText,available,usage}=fixed;
  const prefix=baseText.slice(0,-1)+field;
  const compose=hints=>prefix+JSON.stringify(hints)+'}';
  let used=usage.base, prompt=baseText;
  return {
    accepts(hints,hint,nextBytes){
      if(settings.unit==='bytes'){
        if(fieldBytes+nextBytes>available-usage.base)return false;
        used=usage.base+fieldBytes+nextBytes;
      }else{
        const text=compose([...hints,hint]);
        const measured=measure(settings.count,text);
        if(measured>available)return false;
        prompt=text;
        used=measured;
      }
      return true;
    },
    finish(hints){
      if(settings.unit==='bytes'&&hints.length)prompt=compose(hints);
      return {ok:true,prompt,usage:{...usage,used,remaining:available-used}};
    }
  };
}
module.exports={budgetOf,compact,fixedPart,fit};
