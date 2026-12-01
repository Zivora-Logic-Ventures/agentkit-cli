import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runAdapter} from '../src/adapter.js';
async function fixture(fn,body){const cwd=await mkdtemp(join(tmpdir(),'zai-adapter-'));try{const entry=join(cwd,'adapter.cjs');await writeFile(entry,body);await fn({cwd,entry,node:process.execPath,version:'3.0.7',product:'launchstack',timeoutMs:1000});}finally{await rm(cwd,{recursive:true,force:true})}}
const good=`if(process.argv[2]==='--version')console.log('3.0.7');else console.log(JSON.stringify({argv:process.argv.slice(2),secret:process.env.TEST_SECRET??null}));`;
test('fixed adapter command, minimal environment, parsed result is not a security verdict',()=>fixture(async c=>{process.env.TEST_SECRET='never-inherit';try{const r=await runAdapter(c,'plan');assert.equal(r.status,'INCOMPLETE');assert.equal(r.reason,'SEMANTIC_VERIFICATION_REQUIRED');assert.deepEqual(r.data,{argv:['plan','--json'],secret:null});}finally{delete process.env.TEST_SECRET}},good));
test('version mismatch prevents command execution',()=>fixture(async c=>{const r=await runAdapter({...c,version:'3.0.6'},'plan');assert.equal(r.reason,'VERSION_MISMATCH')},good));
test('arbitrary operations are rejected before subprocess',()=>fixture(async c=>{assert.equal((await runAdapter(c,'apply')).reason,'UNSUPPORTED_OPERATION')},good));
test('timeout and malformed output remain incomplete',async()=>{await fixture(async c=>assert.equal((await runAdapter({...c,timeoutMs:100},'plan')).status,'INCOMPLETE'),`if(process.argv[2]==='--version')console.log('3.0.7');else setInterval(()=>{},1000);`);await fixture(async c=>assert.equal((await runAdapter(c,'plan')).reason,'INVALID_OUTPUT'),`if(process.argv[2]==='--version')console.log('3.0.7');else console.log('secret!');`)});
test('subprocess failure never reports PASS or exposes stderr',()=>fixture(async c=>{const r=await runAdapter(c,'plan');assert.equal(r.status,'INCOMPLETE');assert.ok(!JSON.stringify(r).includes('private-secret'))},`if(process.argv[2]==='--version')console.log('3.0.7');else {console.error('private-secret');process.exit(1);}`));
