'use strict';

// A host-owned, serializable collection. A snapshot contains the original notes
// and belongs in local storage; never use it as a downstream prompt.
const validId = id => Number.isSafeInteger(id) || (typeof id==='string' && !!id.trim());
function copyNote(note) {
  if (!note || typeof note!=='object' || Array.isArray(note))
    throw new TypeError('Each reference must be an object');
  const n=structuredClone(note);
  if (!validId(n.id) || typeof n.text!=='string' || !n.text.trim())
    throw new TypeError('Expected a note id and text');
  return n;
}
function copyChanges(changes) {
  if (!Array.isArray(changes) || changes.length===0)
    throw new TypeError('Expected a non-empty changes array');
  const out=[];
  for (let i=0; i<changes.length; i++) {
    if (!Object.hasOwn(changes,i)) throw new TypeError('Changes must not be sparse');
    const change=changes[i];
    if (!change || typeof change!=='object' || Array.isArray(change))
      throw new TypeError('Each change must be an object');
    if (!Object.hasOwn(change,'op')) throw new TypeError('Missing memory operation');
    const {op}=change;
    if (op==='put' && Object.hasOwn(change,'note')) out.push({op,note:copyNote(change.note)});
    else if (op==='pause' || op==='resume' || op==='forget') {
      if (!Object.hasOwn(change,'id')) throw new TypeError('Missing change id');
      const {id}=change;
      if (!validId(id)) throw new TypeError('Expected a valid change id');
      out.push({op,id});
    } else throw new TypeError('Unknown memory change');
  }
  return out;
}
function createMemory({notes=[],blocked=[],revision=0}={}) {
  if (!Array.isArray(notes) || !Array.isArray(blocked) || !Number.isSafeInteger(revision) || revision<0)
    throw new TypeError('Invalid memory snapshot');
  let records=new Map(), paused=new Set();
  for (const note of notes) {
    const n=copyNote(note);
    if (records.has(n.id)) throw new TypeError('Duplicate note');
    records.set(n.id,n);
  }
  for (const id of blocked) {
    if (!records.has(id)) throw new TypeError('Unknown blocked note');
    paused.add(id);
  }
  function advance() {
    if (revision===Number.MAX_SAFE_INTEGER) throw new RangeError('Revision exhausted');
    revision++;
  }
  function apply(expectedRevision, changes) {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision<0)
      throw new TypeError('Expected a valid revision');
    if (expectedRevision!==revision) return {applied:false,revision};
    const staged=copyChanges(changes);
    // Reading host-owned input might itself have advanced the store.
    if (expectedRevision!==revision) return {applied:false,revision};
    if (revision===Number.MAX_SAFE_INTEGER) throw new RangeError('Revision exhausted');

    // Validate and apply against private copies first. The live collection is
    // touched only after every operation has succeeded.
    // Notes have no external aliases and are replaced, never mutated in place.
    const nextRecords=new Map(records), nextPaused=new Set(paused);
    for (const change of staged) {
      if (change.op==='put') {
        nextRecords.set(change.note.id,change.note);
      } else if (change.op==='pause') {
        if (!nextRecords.has(change.id) || nextPaused.has(change.id))
          throw new RangeError('Invalid pause operation');
        nextPaused.add(change.id);
      } else if (change.op==='resume') {
        if (!nextPaused.has(change.id)) throw new RangeError('Invalid resume operation');
        nextPaused.delete(change.id);
      } else {
        if (!nextRecords.has(change.id)) throw new RangeError('Unknown note');
        nextRecords.delete(change.id); nextPaused.delete(change.id);
      }
    }
    records=nextRecords;
    paused=nextPaused;
    revision++;
    return {applied:true,revision};
  }
  return Object.freeze({
    get size() { return records.size; },
    get revision() { return revision; },
    apply,
    snapshot() {
      return {revision,notes:structuredClone([...records.values()]),blocked:[...paused]};
    },
    put(note) {
      const n=copyNote(note);
      advance();
      records.set(n.id,n); // Replacement never lifts a pause.
      return revision;
    },
    pause(id) {
      if (!records.has(id) || paused.has(id)) return false;
      advance();paused.add(id);return true;
    },
    resume(id) {
      if (!paused.has(id)) return false;
      advance();paused.delete(id);return true;
    },
    forget(id) {
      if (!records.has(id)) return false;
      advance();
      records.delete(id);
      paused.delete(id);
      return true;
    }
  });
}
module.exports={createMemory};
