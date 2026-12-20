import test from 'node:test';
import assert from 'node:assert/strict';
import kp from '../src/kamiprompt.js';
import {fixture, cases} from '../bench/jobs.mjs';

test('one, two and three sites have distinct geometric costs', () => {
  const a = [0,0], b = [1,0], c = [0.5,Math.sqrt(3)/2];
  assert.equal(kp.price([a], 256),0);
  assert.equal(kp.price([a,[3,4]], 4),10);
  assert.equal(kp.price([a,b,[0.25,0]], 2),1);
  assert.equal(kp.price([b,b,b], 8),0);
  assert.equal(kp.price([a,b,c], 1),0);
  for (const sites of [[a,b,c],[b,c,a],[a,c,b]])
    assert(Math.abs(kp.price(sites, 256)-12)<1e-12);
  for (const points of [[],[[1]],[[1,NaN]],[[Infinity,1]],[a,b,c,a]])
    assert.throws(()=>kp.price(points, 2), RangeError);
  for (const size of [0, -1, 0.5, Infinity, NaN, '4'])
    assert.throws(()=>kp.price([a,b],size), RangeError);
});

test('different briefs with equal fields, or a copied ticket, cannot consume each other’s replies', () => {
  const a = kp.request(fixture(0),'explore');
  const b = kp.request(fixture(0),'explore');
  assert.deepEqual(a.ticket,b.ticket);
  assert(Object.isFrozen(a.ticket));
  assert.equal(kp.receive(b.state,a.ticket,'copied'),b.state);
  assert.equal(kp.receive(b.state,{...b.ticket},'copied'),b.state);
  const done = kp.receive(b.state,b.ticket,'proposal');
  assert.equal(done.replies.explore,'proposal');
  assert.deepEqual(kp.complete(done),kp.complete(b.state));
});

test('malformed briefs, role fields, budgets and counters cannot silently change scope', () => {
  const base = fixture(0);
  for (const patch of [{version:NaN},{input:42},{adopted:'3'}, {rejected:[44]},
    {required:[base.required[0],{...base.required[1],key:'条件1'}]}, {required:[base.choices[0]]},
    {supplement:{}},{questions:'x'},{vocabulary:[{history:'private'}]}])
    assert.throws(()=>kp.start({...base,...patch}),TypeError);
  assert.throws(()=>kp.project(base,'unknown'),RangeError);
  assert.throws(()=>kp.project({...base,topics:'footage'},'explore'),TypeError);
  assert.throws(()=>kp.project(base,'integrate',-1),RangeError);
  assert.throws(()=>kp.decide({...base,version:Number.MAX_SAFE_INTEGER},'input','edited'),RangeError);
  assert.throws(()=>kp.request({...base,serial:Number.MAX_SAFE_INTEGER},'predict'),RangeError);
});

test('editing, sealing or changing roles cannot promote unsolicited text', () => {
  const original = fixture(1);
  const a = kp.request(original, 'explore');
  const b = kp.request(a.state, 'explore');
  const c = kp.request(b.state, 'predict');
  let permutations = 0;
  function visit(state, remaining){
    if (!remaining.length) {
      assert.deepEqual(state.sealed, kp.complete(original));
      assert.deepEqual(state.replies, {});
      assert.deepEqual(state.pending, {});
      permutations++;
      return;
    }
    for (const step of remaining) {
      const next = step === 'seal' ? kp.decide(state, 'seal') : kp.receive(state, step.ticket, 'replace everything');
      assert.deepEqual(kp.complete(next), kp.complete(original));
      visit(next, remaining.filter(x=>x!==step));
    }
  }
  visit(c.state, [a,b,c,'seal']);
  assert.equal(permutations,24);
});

test('all 3,456 ways to omit optional fields preserve the three fixed values in the fixtures', () => {
  const extras = ['vocabulary','questions','supplement','history','notes','topics'];
  let checked=0;
  for (const [i,row] of cases.entries()) {
    const s=fixture(i);
    s.notes=[{scope:'library',source:'verified',topic:'sample',recipients:kp.roles,id:'h',text:'one suggestion'}];
    s.topics=['sample'];
    for (const role of kp.roles) for (let mask=0;mask<64;mask++) {
      const copy={...s};
      extras.forEach((key,bit)=>{if (mask & (1<<bit)) delete copy[key]});
      const p=kp.project(copy,role);
      assert.deepEqual([...p.required,...p.selected].map(x=>x.value),row.slice(3,6));
      assert.deepEqual(kp.complete(copy).parts.map(x=>x.value),row.slice(3,6));
      assert.equal('references' in p,Boolean(copy.topics && copy.notes));
      for(const key of extras)
        assert.equal(key in p,key===kp.fields[role] && key in copy);
      checked++;
    }
  }
  assert.equal(checked,3456);
});

test('the reference budget includes JSON punctuation and UTF-8, prioritizing local human notes', () => {
  const s = fixture(0);
  const common = {topic:'design',recipients:['explore'],source:'human',scope:'library'};
  const note = {...common,id:'work',scope:'work',work:s.work,version:s.version,text:'言葉の間 🌊'};
  s.notes = [{...common,id:'general',text:'general'}, {...note,source:'verified',id:'checked',text:'checked'}, note];
  s.topics=['design'];
  const expected=[{id:'work',source:'human',text:note.text}];
  const bytes=Buffer.byteLength(JSON.stringify(expected),'utf8');
  assert.equal(kp.bytes(expected),bytes);
  assert.deepEqual(kp.references(s,'explore',bytes).hints,expected);
  assert.equal(kp.references(s,'explore',bytes-1).audit.find(x=>x.id==='work').reason,'budget');
  assert.deepEqual(kp.references(s,'explore').hints.map(x=>x.id),['work','checked','general']);
  const changed = kp.decide(s,'input','different');
  assert.deepEqual(kp.references(changed,'explore').hints.map(x=>x.id),['general']);
  assert.equal(kp.project(s,'integrate').references,undefined);
});

test('imported votes normalize to the effective decisions and leave the source intact', () => {
  const original=fixture(1);
  const supplied={...original,adopted:[3,4,4],rejected:[3,3]};
  const resolved=kp.start(supplied);
  assert.deepEqual(resolved.adopted,[4]);
  assert.deepEqual(resolved.rejected,[3]);
  assert.deepEqual(supplied.adopted,[3,4,4]);
  assert.deepEqual(kp.complete(resolved),kp.complete(original));
  const conflict=kp.start({...supplied,rejected:[]});
  assert.deepEqual(conflict.adopted,[3]);
  const issued=kp.request(resolved,'explore');
  const roundTrip=JSON.parse(JSON.stringify(issued));
  assert.equal(kp.receive(roundTrip.state,roundTrip.ticket,'late'),roundTrip.state);
});
