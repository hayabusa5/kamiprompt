/* Same pure functions for Node.js and an offline browser. */
'use strict';
const KamiPrompt = (() => {
  const fields = Object.freeze({predict: 'vocabulary', explore: 'questions', integrate: 'supplement'});
  const roles = Object.freeze(Object.keys(fields));
  const bytes = value => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value)).length;
  const present = value => typeof value === 'string' && value.trim().length > 0;
  const validId = x => present(x) || Number.isSafeInteger(x);
  const item = ({id, key, value}) => ({id, key, value});
  function roleField(role) {
    if (!roles.includes(role)) throw new RangeError('Unknown recipient');
    return fields[role];
  }
  function validate(required, choices) {
    if (!Array.isArray(required) || !Array.isArray(choices)) throw new TypeError('Expected item lists');
    const ids = new Set(), keys = new Set();
    for (const x of [...required, ...choices]) {
      if (!x || !validId(x.id) || !validId(x.key) || !validId(x.value) || ids.has(x.id))
        throw new TypeError('Items need a unique id, a key and a value');
      ids.add(x.id);
    }
    for (const x of required) {
      if (keys.has(x.key)) throw new TypeError('Conflicting requirements');
      keys.add(x.key);
    }
  }

  // Low-level merge. Values may be integer labels for Lean correspondence checks.
  // Original candidate order breaks ties. Host briefs enter through start().
  function integrate(required, choices, adopted, rejected) {
    validate(required, choices);
    const result = required.map(item), fixed = new Set(result.map(x => x.key));
    if (!Array.isArray(adopted) || !Array.isArray(rejected)) throw new TypeError('Expected decision lists');
    const yes = new Set(adopted), no = new Set(rejected);
    for (const x of choices) {
      if (!yes.has(x.id) || no.has(x.id) || fixed.has(x.key)) continue;
      result.push(item(x));
      fixed.add(x.key);
    }
    return result;
  }

  // Absence is preferable to an unreviewed or out-of-scope hint.
  // Metadata is provided by the host, never by the model producing a suggestion.
  function references(state, role, maxBytes = 384) {
    roleField(role);
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new RangeError('Invalid byte budget');
    const {work, version, topics = [], notes = []} = state;
    if (!present(work) || !Number.isSafeInteger(version) || version < 0 || !Array.isArray(topics) ||
        !topics.every(present) || !Array.isArray(notes)) throw new TypeError('Invalid reference context');
    const audit = [], matches = [], unique = new Set();
    for (const note of notes) {
      if (!note || typeof note !== 'object' || Array.isArray(note))
        throw new TypeError('Each reference must be an object');
      const {id, source, scope, topic, text, recipients} = note;
      if (!validId(id) || unique.has(id)) throw new TypeError('Reference ids must be unique');
      unique.add(id);
      const sameWork = scope === 'work' && note.work === work;
      const shared = scope === 'library' && note.work == null && note.version == null;
      let reason;
      if (!['human', 'verified'].includes(source)) reason = 'source';
      else if (sameWork && note.version !== version)
        reason = Number.isSafeInteger(note.version) && note.version >= 0 ? 'revision' : 'scope';
      else if (!sameWork && !shared) reason = 'scope';
      else if (!Array.isArray(recipients) || !recipients.includes(role)) reason = 'recipient';
      else if (!present(topic) || !topics.includes(topic)) reason = 'topic';
      else if (!present(text)) reason = 'empty';
      if (reason) audit.push({id, reason});
      else matches.push(note);
    }
    const priority = n => (n.scope === 'work' ? 2 : 0) + (n.source === 'human' ? 1 : 0);
    matches.sort((a, b) => priority(b) - priority(a));
    const hints = [];
    for (const {id, text, source} of matches) {
      const next = {id, source, text};
      if (hints.some(h => h.text === text)) audit.push({id, reason:'duplicate'});
      else if (bytes([...hints, next]) > maxBytes) audit.push({id, reason:'budget'});
      else { hints.push(next); audit.push({id, reason:'used'}); }
    }
    return {hints, audit};
  }
  function project(state, role, maxBytes) {
    const field = roleField(role);
    const {work, version, goal, input, required, choices, adopted, rejected} = state;
    const parts = integrate(required, choices, adopted, rejected);
    const packet = {work, version, goal, input, required:parts.slice(0, required.length),
      selected:parts.slice(required.length)};
    if (state[field] !== undefined) packet[field] = structuredClone(state[field]);
    const {hints} = references(state, role, maxBytes);
    if (hints.length) packet.references = hints;
    return packet;
  }
  function complete(state) {
    const {work, version, goal, input, required, choices, adopted, rejected} = state;
    const parts = integrate(required, choices, adopted, rejected);
    const lines = [goal, input === goal ? '' : input, ...parts.map(x => x.value)];
    return {work, version, parts, text:lines.filter(x => x !== '').join('\n')};
  }
  function start(data) {
    const initial = structuredClone({version:1, required:[], choices:[], adopted:[], rejected:[],
      ...data, sealed:null, pending:{}, serial:0, replies:{}});
    if (!present(initial.work) || !present(initial.goal) || typeof initial.input !== 'string' ||
        !Number.isSafeInteger(initial.version) || initial.version < 0) throw new TypeError('Invalid brief');
    validate(initial.required, initial.choices);
    for (const x of [...initial.required, ...initial.choices]) {
      if (!present(x.value)) throw new TypeError('Brief text must be a non-empty string');
    }
    const options = new Set(initial.choices.map(x => x.id));
    for (const list of [initial.adopted,initial.rejected]) {
      if (!Array.isArray(list) || !list.every(id=>options.has(id))) throw new TypeError('Unknown choice');
    }
    // Normalize historical votes for clients that display the decision arrays.
    const accepted = integrate(initial.required, initial.choices, initial.adopted, initial.rejected);
    initial.adopted = accepted.slice(initial.required.length).map(x=>x.id);
    initial.rejected = [...new Set(initial.rejected)];
    for (const field of ['vocabulary', 'questions']) {
      const list = initial[field];
      if (list !== undefined && !(Array.isArray(list) && list.every(present)))
        throw new TypeError('Expected a list of strings for '+field);
    }
    if (initial.supplement !== undefined && typeof initial.supplement !== 'string')
      throw new TypeError('Expected a string for supplement');
    return initial;
  }
  function next(n) {
    if (!Number.isSafeInteger(n+1)) throw new RangeError('Counter exhausted');
    return n+1;
  }
  function revise(s, patch) {
    return {...s, ...patch, version:next(s.version), pending:{}, replies:{}, sealed:null};
  }
  /**
   * Apply a host command to the current state returned by this API.
   * Normalize imported decisions with start() before calling decide().
   * Never pass model output to this function as an event.
   */
  function decide(s, action, value) {
    if (s.sealed) return action === 'reopen' ? revise(s, {}) : s;
    if (action === 'seal') return {...s, sealed:complete(s), pending:{}, replies:{}};
    if (action === 'input') return typeof value === 'string' && value !== s.input ? revise(s, {input:value}) : s;
    const target = s.choices.find(c => c.id === value);
    if (!target || !['adopt','reject','clear'].includes(action)) return s;
    const picking = action === 'adopt';
    if (picking && s.required.some(x => x.key === target.key)) return s;
    // start() normalizes decisions. A repeat leaves the order, replies and
    // outstanding tickets intact without comparing whole sets pairwise.
    const chosen = s.adopted.includes(value), declined = s.rejected.includes(value);
    if ((picking && chosen) || (action === 'reject' && declined) ||
        (action === 'clear' && !chosen && !declined)) return s;
    const sameKey = picking && new Set(s.choices.filter(c => c.key === target.key).map(c => c.id));
    const adopted = s.adopted.filter(id => id !== value && !(picking && sameKey.has(id)));
    const rejected = s.rejected.filter(id => id !== value);
    if (picking) adopted.push(value);
    if (action === 'reject') rejected.push(value);
    return revise(s, {adopted, rejected});
  }
  function request(s, role) {
    roleField(role);
    if (s.sealed) throw new Error('Reopen the brief before requesting new proposals');
    const serial = next(s.serial);
    // Keep the ticket in the host callback. Object identity separates independent
    // drafts with identical names, revisions and serials. Reissue after restart.
    const ticket = Object.freeze({work:s.work, version:s.version, role, serial});
    const replies = {...s.replies};
    delete replies[role];
    return {state:{...s, serial, replies, pending:{...s.pending, [role]:ticket}}, ticket};
  }
  // A reply is always a proposal, even when it matches the latest request.
  function receive(s, ticket, text) {
    if (s.sealed || !ticket || !present(text) || !roles.includes(ticket.role) ||
        ticket.work !== s.work || ticket.version !== s.version ||
        !Number.isSafeInteger(ticket.serial) || s.pending[ticket.role] !== ticket) return s;
    const pending = {...s.pending};
    delete pending[ticket.role];
    return {...s, pending, replies:{...s.replies, [ticket.role]:text}};
  }
  // A separate mathematical example for up to three distinct sites.
  function price(points, alphabet) {
    if (!Array.isArray(points) || points.length < 1 || points.length > 3 ||
        !Number.isSafeInteger(alphabet) || alphabet < 1 ||
        !points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))
      throw new RangeError('Expected 1–3 planar sites and a positive alphabet size');
    if (alphabet === 1) return 0;
    const perimeter = points.reduce((sum, [x, y], i) => {
      const [u, v] = points[(i + 1) % points.length];
      return sum + Math.hypot(x-u, y-v);
    }, 0);
    const cost = perimeter / 2 * Math.log2(alphabet);
    if (!Number.isFinite(cost)) throw new RangeError('Cost outside the numeric range');
    return cost;
  }
  return Object.freeze({roles, fields, bytes, integrate, project, references, complete,
    start, decide, request, receive, price});
})();
if (typeof module !== 'undefined') module.exports = KamiPrompt;
