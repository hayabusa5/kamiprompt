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
function createMemory({notes=[],blocked=[],revision=0}={}) {
  if (!Array.isArray(notes) || !Array.isArray(blocked) || !Number.isSafeInteger(revision) || revision<0)
    throw new TypeError('Invalid memory snapshot');
  const records=new Map(), paused=new Set();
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
  return Object.freeze({
    get size() { return records.size; },
    get revision() { return revision; },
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
