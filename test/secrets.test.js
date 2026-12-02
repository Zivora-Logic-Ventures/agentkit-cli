import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {sealSecret,openSecret,rotateSecret} from '../src/secrets.js';
const scope={organization:'org',project:'project',environment:'prod',tenant:'tenant-a',name:'api-key'};
const key=randomBytes(32),nextKey=randomBytes(32);
test('authenticated encryption conceals secret and uses a fresh nonce for every envelope',()=>{const value='credential-only-in-memory';const a=sealSecret({scope,value,key,keyId:'v1'}),b=sealSecret({scope,value,key,keyId:'v1'});assert.notEqual(a.nonce,b.nonce);assert.ok(!JSON.stringify(a).includes(value));assert.equal(openSecret({scope,envelope:a,key,keyId:'v1'}),value);});
test('incorrect scope, wrong key, altered metadata and tampered ciphertext fail closed',()=>{const envelope=sealSecret({scope,value:'hidden-value',key,keyId:'v1'});for(const args of [{scope:{...scope,tenant:'tenant-b'}},{key:nextKey},{keyId:'v2'},{envelope:{...envelope,tag:randomBytes(16).toString('base64')}},{envelope:{...envelope,ciphertext:'AAAA'}}])assert.throws(()=>openSecret({scope,envelope,key,keyId:'v1',...args}),e=>!e.message.includes('hidden-value'));});
test('rotation authenticates the old envelope and binds the replacement key version',()=>{const a=sealSecret({scope,value:'secret',key,keyId:'v1'});const b=rotateSecret({scope,envelope:a,oldKey:key,oldKeyId:'v1',newKey:nextKey,newKeyId:'v2'});assert.equal(openSecret({scope,envelope:b,key:nextKey,keyId:'v2'}),'secret');assert.throws(()=>openSecret({scope,envelope:b,key,keyId:'v1'}));assert.throws(()=>rotateSecret({scope,envelope:a,oldKey:key,oldKeyId:'v1',newKey:key,newKeyId:'v1'}));});
