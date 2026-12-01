import test from 'node:test';
import assert from 'node:assert/strict';
import {strictJson} from '../src/json.js';
test('strict JSON rejects duplicate keys including escaped aliases',()=>{for(const s of ['{"a":1,"a":2}','{"a":1,"\\u0061":2}','{"x":[{"a":1,"a":2}]}'])assert.throws(()=>strictJson(s),/duplicate/i);});
test('strict JSON keeps nested objects independent and accepts ordinary JSON',()=>{const x={a:[{b:1},{b:2}],c:'quote" slash\\ unicode☃',n:-1.2e10,z:null};assert.deepEqual(strictJson(JSON.stringify(x)),x);});
test('strict JSON enforces depth and size before parsing',()=>{assert.throws(()=>strictJson('['.repeat(65)+'0'+']'.repeat(65)),/depth/i);assert.throws(()=>strictJson('"'+ 'x'.repeat(2097152)+'"'),/size/i);});
test('strict JSON rejects malformed input and trailing data',()=>{for(const s of ['{"x":1,}','[1,]','{"x":01}','true false','"unterminated','[undefined]'])assert.throws(()=>strictJson(s));});
