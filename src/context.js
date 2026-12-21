'use strict';

// Reference selection is separate from the decision ledger. Never ask a model
// whether to keep a requirement, approve a note, or expand a recipient list.
const {isDeepStrictEqual} = require('node:util');
const kp = require('./kamiprompt.js');
const {shortlist} = require('./search.js');
const text = s => typeof s === 'string' && s.trim().length > 0;
const validId = id => text(id) || Number.isSafeInteger(id);
const keyOf = s => s.normalize('NFC').trim().replace(/\s+/gu,' ');
const listOf = (xs, test) => Array.isArray(xs) && xs.length > 0 && Array.from(xs).every(test);
function integer(n, label, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new RangeError('Invalid '+label);
  return n;
}
function settings(options, model) {
  if (!options || typeof options!=='object' || Array.isArray(options)) throw new TypeError('Invalid context options');
  const {maxBytes=384, maxItems=8, maxCandidates=8, mode='all',
    timeoutMs=15000, signal, searchLimit, clock=Date.now} = options;
  const allowed = ['maxBytes','maxItems','clock','searchLimit'];
  if (model) allowed.push('maxCandidates','mode','timeoutMs','signal');
  if (Object.keys(options).some(k=>!allowed.includes(k))) throw new TypeError('Unknown context option');
  integer(maxBytes,'maxBytes');
  integer(maxItems,'maxItems');
  if(searchLimit!==undefined) integer(searchLimit,'searchLimit',1);
  integer(maxCandidates,'maxCandidates');
  integer(timeoutMs,'timeoutMs',1,2147483647);
  if (!['unique','all'].includes(mode)) throw new RangeError('Invalid mode');
  if (typeof clock !== 'function') throw new TypeError('Expected a clock');
  if (signal !== undefined && !(signal instanceof AbortSignal)) throw new TypeError('Expected an AbortSignal');
  return {maxBytes,maxItems,maxCandidates,mode,timeoutMs,signal,clock,searchLimit};
}

// Do not forward arbitrary state, callback tickets, or other recipients' fields.
function prepare(brief, role, opts) {
  if (!text(role) || !brief || !text(brief.input)) throw new TypeError('Expected a role and a request');
  const {work,version=1,input,goal=input,required=[],choices=[],adopted=[],rejected=[],
    topics=[],notes=[],blocked=[],revision=0} = brief;
  if (!Array.isArray(topics) || !Array.from(topics).every(text) || !Array.isArray(notes) ||
      !Array.isArray(blocked) || !Array.from(blocked).every(validId)) throw new TypeError('Invalid memory context');
  integer(revision,'revision');
  const field = kp.roles.includes(role) ? kp.fields[role] : undefined;
  const core = kp.start({work,version,input,goal,required,choices,adopted,rejected,
    ...(field && brief[field] !== undefined ? {[field]:brief[field]} : {})});
  const packet = kp.project(core,field ? role : 'explore',0);
  const now = integer(opts.clock(),'clock result');
  const topicSet = new Set(topics), denied = new Set(core.rejected), paused = new Set(blocked);
  const known = new Set(core.choices.map(c=>c.id));
  const selected = new Set(core.adopted);
  const excludedText = new Set(core.choices.filter(c=>denied.has(c.id)).map(c=>keyOf(c.value)));
  const ids = new Set(), audit = new Map();
  const groups = [[],[],[],[]];
  for (const n of notes) {
    if (!n || typeof n!=='object' || Array.isArray(n)) throw new TypeError('Each reference must be an object');
    if (!validId(n.id) || ids.has(n.id)) throw new TypeError('Reference ids must be unique');
    ids.add(n.id);
    const sameWork = n.scope === 'work' && n.work === work;
    const local = sameWork && n.version === version;
    const shared = n.scope === 'library' && n.work == null && n.version == null;
    const recipient = listOf(n.recipients,text) && n.recipients.includes(role);
    const trusted = n.source === 'human' || n.source === 'verified';
    const rejected = denied.has(n.id) || n.decisionStatus === 'rejected' ||
      (n.decisionId != null && denied.has(n.decisionId));
    // A host's negative decision outlives permission to display the note.
    // Only sources in this request's scope may affect other ids. Collect all
    // negatives before comparing copies, independently of their input order.
    if (rejected && trusted && (local || shared) && recipient &&
        topicSet.has(n.topic) && text(n.text)) excludedText.add(keyOf(n.text));
    let reason;
    if (paused.has(n.id)) reason='blocked';
    else if (sameWork && !local && Number.isSafeInteger(n.version) && n.version>=0) reason='revision';
    else if (!(local || shared)) reason='scope';
    else if (!recipient) reason='recipient';
    else if (!topicSet.has(n.topic)) reason='topic';
    else if (!text(n.text)) reason='empty';
    else if (!trusted || n.referenceStatus!=='verified') reason='unverified';
    else if (n.localPermission!==true) reason='permission';
    else if (n.expired!==false || (n.expiresAt!=null &&
      (!Number.isSafeInteger(n.expiresAt) || n.expiresAt<=now))) reason='expired';
    else if (rejected) reason='rejected';
    else if (n.decisionStatus==='adopted' ? !selected.has(n.decisionId) :
        n.decisionStatus!=='uncommitted' || (n.decisionId!=null && !known.has(n.decisionId))) reason='decision';
    if (reason) audit.set(n.id,reason);
    else groups[(local?0:2)+(n.source==='human'?0:1)].push(n);
  }
  const seen = new Set(), candidates = [];
  for (const [priority,group] of groups.entries()) for (const {id,source,text} of group) {
    const key = keyOf(text);
    const hint = {id,source,text};
    const size = kp.bytes(hint);
    if (excludedText.has(key)) audit.set(id,'rejected');
    else if (seen.has(key)) audit.set(id,'duplicate');
    else if (opts.maxItems===0) audit.set(id,'limit');
    else if (size+2 > opts.maxBytes) audit.set(id,'budget');
    else {
      candidates.push({hint,size,priority});
      seen.add(key);
    }
  }
  const picked=opts.searchLimit===undefined ? candidates : shortlist(input,candidates,audit,opts.searchLimit);
  return {packet,audit,candidates:picked,ids};
}

function render(plan,opts,accepted,reason,judged=0) {
  const {packet,audit,candidates,ids} = plan;
  const hints = [];
  let referenceBytes=0;
  for (const {hint,size} of candidates) {
    const next=referenceBytes+(hints.length===0?2:1)+size;
    if (!accepted.has(hint.id)) audit.set(hint.id,reason??'irrelevant');
    else if (hints.length>=opts.maxItems) audit.set(hint.id,'limit');
    else if (next>opts.maxBytes) audit.set(hint.id,'budget');
    else {
      hints.push(hint);
      referenceBytes=next;
      audit.set(hint.id,'used');
    }
  }
  if (hints.length) packet.references=hints;
  // The transport keeps work/version and the full schema. A local prompt can
  // omit bookkeeping, repeated requests and empty arrays.
  const {work,version,...body}=packet;
  if (body.goal===body.input) delete body.goal;
  for (const key of ['required','selected']) if (!body[key].length) delete body[key];
  return {packet,prompt:JSON.stringify(body),referenceBytes,judged,
    reason:reason??(hints.length?'selected':'none'),
    audit:[...ids].map(id=>({id,reason:audit.get(id)}))};
}

function packContext(brief,role,options={}) {
  const opts=settings(options,false);
  const plan=prepare(brief,role,opts);
  return render(plan,opts,new Set(plan.candidates.map(x=>x.hint.id)));
}

// Compare snapshots of the same representation. In particular, structuredClone
// strips custom prototypes, so comparing a raw object to its clone is incorrect.
function readSnapshot(readState) {
  const state=readState();
  try { return structuredClone(state); }
  catch { throw new TypeError('Expected cloneable context data'); }
}

// A callback may ignore cancellation. Race it against a single deadline for the
// whole selection, and never mix a late result with a newer version.
async function selectContext(readState,role,judge,options={}) {
  const opts=settings(options,true);
  if (typeof judge!=='function' || typeof readState!=='function') throw new TypeError('Expected callbacks');
  const deadline=performance.now()+opts.timeoutMs;
  const snapshot=readSnapshot(readState);
  const plan=prepare(snapshot,role,opts);
  let judged=0;
  function current() {
    const state=readSnapshot(readState);
    const latest=prepare(state,role,opts);
    const changed=!isDeepStrictEqual(state,snapshot) || !isDeepStrictEqual(latest.candidates,plan.candidates);
    return {changed,latest};
  }
  const skip=(p,why)=>render(p,opts,new Set(),why,judged);
  if (opts.signal?.aborted) return skip(plan,'aborted');
  if (performance.now()>=deadline) return skip(plan,'timeout');
  if (!plan.candidates.length) return skip(plan,'none');
  if (plan.candidates.length>opts.maxCandidates) return skip(plan,'tooManyCandidates');

  const yes=new Set(), controller=new AbortController();
  let stop;
  const stopped=new Promise(resolve=>{stop=resolve;});
  let failure;
  function cancel(why) {
    if (failure) return;
    failure=why;
    stop(undefined);
    controller.abort();
  }
  const onAbort=()=>cancel('aborted');
  opts.signal?.addEventListener('abort',onAbort,{once:true});
  const remaining=Math.max(1,Math.ceil(deadline-performance.now()));
  const timer=setTimeout(()=>cancel('timeout'),remaining);
  try {
    for (const {hint} of plan.candidates) {
      const {changed,latest}=current();
      if (changed) return skip(latest,'stale');
      if (failure) return skip(latest,failure);
      if (performance.now()>=deadline) {cancel('timeout');return skip(latest,'timeout');}
      let vote;
      try {
        judged++;
        vote=await Promise.race([stopped,
          judge({request:plan.packet.input,memo:hint.text},{signal:controller.signal})]);
      } catch {
        cancel('unavailable');
      }
      if (performance.now()>=deadline) cancel('timeout');
      if (failure) break;
      if (typeof vote!=='boolean') {cancel('invalid');break;}
      if (vote) yes.add(hint.id);
    }
    const {changed,latest}=current();
    if (changed) return skip(latest,'stale');
    // A synchronous read can run past the deadline before timers get a turn.
    if (performance.now()>=deadline) cancel('timeout');
    if (failure) return skip(latest,failure);
    if (opts.mode==='unique' && yes.size>1) return skip(latest,'ambiguous');
    return render(latest,opts,yes,undefined,judged);
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort',onAbort);
  }
}

module.exports={packContext,selectContext};
