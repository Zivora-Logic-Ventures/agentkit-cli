import test from 'node:test';
import assert from 'node:assert/strict';
import {validateReleaseCandidate} from '../scripts/release-verify.mjs';
const sha='a'.repeat(40),artifactSha256='b'.repeat(64);
const group=()=>({status:'PASS',samples:Array.from({length:10},(_,i)=>({trial:i+1,status:'PASS',ms:10,tokens:10,completionTokens:5,completionTokensPerSecond:500})),p50Ms:10,p95Ms:10,maxMs:10});
const input=()=>({packageJson:{name:'@zivora/agentkit',version:'1.0.0',private:false,license:'Apache-2.0'},sourceCommit:sha,matrixResult:'success',artifactSha256,report:{schema:1,status:'PASS',sourceCommit:sha,artifactSha256,engine:'llama.cpp b12606',model:'Qwen2.5-0.5B-Instruct Q4_K_M',modelSha256:'74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db',engineArchiveSha256:'23ad17d2052e35a7c0a16a7d84a46b3f44c0f90d8ef438e27712c1c158321024',inference:group(),application:group()},issues:Array.from({length:22},(_,i)=>({number:i+2,state:'closed',state_reason:'completed'}))});
test('release gate accepts only exact artifact, commit, live qualification and closed acceptance issues',()=>{assert.equal(validateReleaseCandidate(input()).status,'PASS');for(const mutation of [x=>x.packageJson.private=true,x=>x.packageJson.license='UNLICENSED',x=>x.report.artifactSha256='c'.repeat(64),x=>x.report.sourceCommit='c'.repeat(40),x=>x.report.inference.samples[0].status='FAIL',x=>x.report.application.samples.pop(),x=>x.report.application.p95Ms=0,x=>x.issues[0].state='open',x=>x.issues[0].state_reason='not_planned',x=>x.issues.pop()]){const x=input();mutation(x);assert.equal(validateReleaseCandidate(x).status,'FAIL');}});
test('qualification and publication are sequential gates, not circular issue prerequisites',()=>{
  const x=input();x.matrixResult='success';for(const issue of x.issues.filter(i=>[20,21].includes(i.number))){issue.state='open';issue.state_reason=null;}
  assert.equal(validateReleaseCandidate(x).status,'PASS');
  for(const result of ['failure','cancelled','skipped',undefined])assert.equal(validateReleaseCandidate({...x,matrixResult:result}).status,'FAIL');
  x.issues.find(i=>i.number===19).state='open';assert.equal(validateReleaseCandidate(x).status,'FAIL');
});
test('qualification recognizes exact SHA-256 source identity and rejects invalid hash or abandoned issue',()=>{
  const x=input();x.matrixResult='success';x.sourceCommit='c'.repeat(64);x.report.sourceCommit=x.sourceCommit;assert.equal(validateReleaseCandidate(x).status,'PASS');
  x.issues.find(i=>i.number===21).state_reason='not_planned';assert.equal(validateReleaseCandidate(x).status,'FAIL');
});
