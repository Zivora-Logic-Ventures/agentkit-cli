import test from 'node:test';
import assert from 'node:assert/strict';
import { capabilityOrder } from '../src/graph.js';
test('dependency order is deterministic regardless of input order',()=>{
  const graph=[{id:'worker',requires:['queue','db']},{id:'queue',requires:[]},{id:'api',requires:['db']},{id:'db',requires:[]}];
  assert.deepEqual(capabilityOrder(graph),['db','api','queue','worker']);
  assert.deepEqual(capabilityOrder(graph.toReversed()),capabilityOrder(graph));
});
test('duplicate identities and dependencies are rejected',()=>{
  assert.throws(()=>capabilityOrder([{id:'a',requires:[]},{id:'a',requires:[]}]),/duplicate/i);
  assert.throws(()=>capabilityOrder([{id:'a',requires:['b','b']},{id:'b',requires:[]}]),/duplicate/i);
});
test('unknown dependency is rejected',()=>assert.throws(()=>capabilityOrder([{id:'a',requires:['b']}]),/unknown/i));
test('cycles and self cycles fail closed',()=>{
  assert.throws(()=>capabilityOrder([{id:'a',requires:['b']},{id:'b',requires:['a']}]),/cycle/i);
  assert.throws(()=>capabilityOrder([{id:'a',requires:['a']}]),/cycle/i);
});
test('deep graph is iterative and handles 10k dependencies',()=>{
  const graph=Array.from({length:10000},(_,i)=>({id:`n${i}`,requires:i?[`n${i-1}`]:[]}));
  const result=capabilityOrder(graph.toReversed());assert.equal(result.length,10000);assert.equal(result.at(-1),'n9999');
});
test('empty graph and malformed inputs',()=>{
  assert.deepEqual(capabilityOrder([]),[]);
  assert.throws(()=>capabilityOrder([{id:'a',requires:[],extra:1}]));
  assert.throws(()=>capabilityOrder([{id:'*',requires:[]}]));
});
