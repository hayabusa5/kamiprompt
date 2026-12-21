import test from 'node:test';
import assert from 'node:assert/strict';
import {compareJoint,validIndices,orderStatus} from '../bench/joint/score.mjs';

test('order differences exclude failed observations and separate failure direction',async()=>{
  const result=await compareJoint();
  assert.deepEqual(result.context100.changed,['B19']);
  assert.deepEqual(Object.values(result).map(r=>[r.changed.length,r.comparable,r.outputChanged.length]),
    [[1,98,3],[15,60,15],[32,90,37]]);
  assert.deepEqual(result.context100.orderFailures,{forwardOnly:['C06','C19'],reverseOnly:[],both:[]});
  assert.deepEqual(result.validation100.orderFailures.forwardOnly,['H3c','H3d']);
  assert.deepEqual(result.validation100.orderFailures.reverseOnly,['I4a','H5a','H5b']);
  assert.deepEqual(result.validation100.orderFailures.both,['H3a','H3b','H5c','I4d','H5d']);
});

test('index validation covers boundaries, duplicates and malformed values',()=>{
  assert.equal(validIndices([1,3],3),true);
  assert.equal(validIndices([],0),true);
  assert.equal(validIndices([0],3),false);
  assert.equal(validIndices([4],3),false);
  assert.equal(validIndices([1,1],3),false);
  assert.equal(validIndices([1.5],3),false);
  assert.equal(validIndices(null,3),false);
  assert.equal(validIndices(new Array(1),3),false);
});

test('one-sided and two-sided failures have distinct labels',()=>{
  assert.equal(orderStatus(true,false),'reverseOnly');
  assert.equal(orderStatus(false,true),'forwardOnly');
  assert.equal(orderStatus(false,false),'both');
  assert.equal(orderStatus(true,true),'comparable');
});
