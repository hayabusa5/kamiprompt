import kp = require('../src/index.js');
import * as imported from '../src/index.js';

const initial: kp.StartInput = {
  work: 'demo',
  input: '短い依頼',
  goal: '目的',
  required: [{id: 'r1', key: 'format', value: 'Markdown'}],
  choices: [{id: 'c1', key: 'tone', value: '簡潔'}],
};

let state = kp.start(initial);
state = kp.decide(state, 'adopt', 'c1');
const asked = kp.request(state, 'explore');
state = kp.receive(asked.state, asked.ticket, '提案');
state = kp.decide(state, 'seal');
const finished = kp.complete(state);
const projected = kp.project(state, 'explore');
const selected = kp.references(state, 'explore');
const otherVersion: kp.AuditReason = 'revision';
const reason: kp.AuditReason | undefined = selected.audit[0]?.reason;
// @ts-expect-error unknown audit labels must not be silently accepted
const typo: kp.AuditReason = 'revison';
void [otherVersion, reason, typo];
kp.packContext(state, 'write');
kp.selectContext(() => state, 'write', () => true);

const brief: kp.Brief = {
  ...initial,
  topics: ['制作'],
  notes: [{
    id: 'm1', source: 'human', scope: 'library', topic: '制作', text: '参考',
    recipients: ['explore'], referenceStatus: 'verified', localPermission: true,
    expired: false, decisionStatus: 'uncommitted',
  }],
};
const packed = kp.packContext(brief, 'explore', {maxBytes: 512, maxItems: 4});
const judge: kp.Judge = ({request, memo}, {signal}) =>
  Boolean(request && memo && !signal.aborted);
const chosen = kp.selectContext(() => brief, 'explore', judge, {mode: 'all'});
const appleJudge = kp.createAppleJudge({executable: '/usr/bin/true'});
const memory = kp.createMemory({notes: brief.notes??[]});

void [finished, projected, selected, packed, chosen, appleJudge, memory];
void imported.start;
void kp.selectContext(() => brief, 'write', appleJudge);
// @ts-expect-error a model option cannot be applied to local packing
kp.packContext(brief, 'write', {mode:'all'});
// @ts-expect-error the executable must be explicit
kp.createAppleJudge({});
// @ts-expect-error the old API requires a goal
kp.start({work:'example', input:'text'});

const options: kp.PlanOptions = {budget:{unit:'bytes',limit:512,reserve:32},searchLimit:4,searchMode:'coverage'};
const result: kp.PlanResult = imported.planContext(brief,'write',options);
if(result.ok) {
  const text: string=result.prompt;
  void [text,result.usage.used,result.usage.remaining];
  // @ts-expect-error only the measured prompt is available
  void result.packet;
} else {
  void result.usage.shortfall;
  // @ts-expect-error over-limit results have no prompt
  void result.prompt;
}
const tokenBudget: kp.InputBudget={unit:'tokens',limit:100,countTokens:prompt=>prompt.length};
void kp.selectPlan(()=>brief,'write',judge,{budget:tokenBudget,mode:'all'});
const batch=[{op:'put',note:{id:1,text:'test'}},{op:'pause',id:1}] as const;
const updated=memory.apply(memory.revision,batch);
void [updated.applied,updated.revision];
// @ts-expect-error unknown operation
memory.apply(0,[{op:'approve',id:1}]);
// @ts-expect-error no implicit tokenizer
kp.planContext(brief,'write',{budget:{unit:'tokens',limit:50}});
// @ts-expect-error token counting is synchronous
kp.planContext(brief,'write',{budget:{unit:'tokens',limit:50,countTokens:async()=>42}});
// @ts-expect-error byte budgets cannot override measurement
kp.planContext(brief,'write',{budget:{unit:'bytes',limit:50,countTokens:()=>0}});
// @ts-expect-error a plan needs a total budget
kp.planContext(brief,'write',{format:'compact'});
// @ts-expect-error searchMode without a shortlist limit has no meaning
kp.packContext(brief,'write',{searchMode:'coverage'});
kp.planContext(brief,'write',{budget:{unit:'bytes',limit:500,reserve:undefined,countTokens:undefined}});
kp.packContext(brief,'write',{conflictPolicy:'omit',searchLimit:1});
declare const response: unknown;
const refs: kp.CitationResult=kp.checkCitations(result,response);
if(refs.status==='cited') {
  const ids: kp.Id[]=refs.evidence;
  void [ids,refs.text];
} else {
  // @ts-expect-error no model text survives a rejected or empty citation list
  void refs.text;
}
// @ts-expect-error use a measured plan, not an unbounded packet
kp.checkCitations(packed,response);

const groups: kp.SourceGroups=[[1,'record-a'],['record-b']] as const;
const ready: kp.SourcePlan=kp.requireSources(result,groups);
if(ready.status==='ready'){
  const input: string=ready.prompt;
  const v=ready.check(response);
  if(v.status==='cited')void [input,v.text,v.evidence];
  else if(v.status==='missing')void v.missing[0];
  else {
    // @ts-expect-error invalid and abstain do not return answer text
    void v.text;
  }
} else {
  // @ts-expect-error unavailable prompts cannot be sent
  void ready.prompt;
}
// @ts-expect-error alternatives must be nested
kp.requireSources(result,[1,2]);
// @ts-expect-error only plans with a measured input budget are supported
kp.requireSources(packed,groups);

const sourceOptions: kp.SourceOptions={budget:{unit:'bytes',limit:1024}};
const specific: kp.SourceSelection=kp.planSources(brief,'explore',groups,sourceOptions);
if(specific.status==='ready'){
  const verified=specific.check(response);
  void [specific.usage.used,specific.referenceBytes,specific.sourceIds,specific.prompt];
  if(verified.status==='invalid'){
    const why: 'answer'|'unknown'|'duplicate'=verified.reason;
    void why;
  }
} else {
  // @ts-expect-error no sendable data from a failed search
  void specific.prompt;
  if(specific.status==='missing')void specific.unknownIds;
  if(specific.status==='blocked'&&specific.reason==='noFit')void specific.unknownIds?.length;
  if(specific.status==='blocked'&&specific.reason==='requiredTooLarge')void specific.usage.shortfall;
}
// @ts-expect-error exact source selection uses explicit groups
kp.planSources(brief,'explore',groups,{...sourceOptions,searchLimit:3});
// @ts-expect-error a total budget is required
kp.planSources(brief,'explore',groups,{});
