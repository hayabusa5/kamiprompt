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
const memory = kp.createMemory({notes: brief.notes});

void [finished, projected, selected, packed, chosen, appleJudge, memory];
void imported.start;
void kp.selectContext(() => brief, 'write', appleJudge);
// @ts-expect-error a model option cannot be applied to local packing
kp.packContext(brief, 'write', {mode:'all'});
// @ts-expect-error the executable must be explicit
kp.createAppleJudge({});
// @ts-expect-error the old API requires a goal
kp.start({work:'example', input:'text'});
