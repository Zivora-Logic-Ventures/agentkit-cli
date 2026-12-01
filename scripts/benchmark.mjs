import { performance } from 'node:perf_hooks';
import { cpus, totalmem, platform, arch, release } from 'node:os';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash, generateKeyPairSync } from 'node:crypto';
import assert from 'node:assert/strict';
import { capabilityOrder } from '../src/graph.js';
import { compilePolicy, digest, runGuard, releaseGate, REQUIRED_GATES } from '../src/core.js';
import { strictJson } from '../src/json.js';
import { createBroker, signEvidence, verifyEvidence } from '../src/broker.js';
import { runAgent } from '../src/agent.js';
const sha=s=>createHash('sha256').update(s).digest('hex');
const manifest={version:1,project:'benchmark',tools:Array.from({length:100},(_,i)=>({id:`tool${i}`,environments:['test'],tenants:['a'],approval:'none'}))};
const graph=Array.from({length:10000},(_,i)=>({id:`node${i}`,requires:i?[`node${i-1}`]:[]})).reverse();
const cases=Array.from({length:10000},(_,i)=>({id:`case${i}`,request:{tool:`tool${i%100}`,environment:'test',tenant:i%2?'b':'a'},expect:i%2?'DENY':'ALLOW'}));
const compiled=compilePolicy(manifest), binding={source:'fixture',policy:compiled.hash};
const checks=Object.fromEntries(REQUIRED_GATES.map(x=>[x,'PASS']));
const keys=generateKeyPairSync('ed25519'), signed=signEvidence(binding,checks,keys.privateKey);
const raw=JSON.stringify(cases);const context={principal:'benchmark',environment:'test',tenant:'a'};
const n=30,warmups=3;
async function bench(id,description,corpus,fn){
  for(let i=0;i<warmups;i++)await fn();
  const samples=[],cpu=[];for(let i=0;i<n;i++){const c=process.cpuUsage(),t=performance.now();await fn();samples.push(performance.now()-t);const d=process.cpuUsage(c);cpu.push((d.user+d.system)/1000);}
  const sorted=[...samples].sort((a,b)=>a-b),pct=p=>sorted[Math.ceil(p*n)-1];
  return {id,description,corpus_sha256:digest(corpus),repetitions:n,warmups,p50_ms:pct(.5),p95_ms:pct(.95),max_ms:sorted.at(-1),mean_cpu_ms:cpu.reduce((a,b)=>a+b,0)/n,samples_ms:samples,failures:0};
}
const results=[];
results.push(await bench('CORE-01','10,000-node dependency chain',graph,()=>{const order=capabilityOrder(graph);assert.equal(order.length,10000);for(let i=0;i<order.length;i++)assert.equal(order[i],`node${i}`);}));
results.push(await bench('CORE-02','10,000 policy decisions; 100 tools; half forbidden',cases,()=>{for(const c of cases)assert.equal(compiled.decide(c.request).effect,c.expect);}));
results.push(await bench('CORE-03','10,000-case guard suite including policy compilation',{manifest,cases},()=>{const r=runGuard(manifest,cases);assert.equal(r.status,'PASS');assert.equal(r.results.filter(x=>x.effect==='DENY').length,5000);}));
results.push(await bench('CORE-04','Strict JSON parse of 10,000 cases',cases,()=>{assert.deepEqual(strictJson(raw),cases);}));
results.push(await bench('CORE-05','1,000 signed evidence verifications',{binding,checks},()=>{for(let i=0;i<1000;i++)assert.equal(verifyEvidence(signed,binding,keys.publicKey).status,'PASS');assert.equal(releaseGate({}).status,'INCOMPLETE');}));
results.push(await bench('CORE-06','100 two-step synthetic model/broker loops',{manifest,context},async()=>{let count=0;const broker=createBroker({manifest,context,approvalKey:keys.publicKey,maxCalls:100,tools:{tool0:{schema:{},handler:async()=>{count++;return 'ok';}}}});for(let i=0;i<100;i++){let step=0;const r=await runAgent({broker,messages:[{role:'user',content:'fixture'}],provider:{complete:async()=>({status:'PASS',text:step++?'          {"type":"final","text":"done"}':'{"type":"tool","tool":"tool0","args":{}}',usage:{total_tokens:5}})}});assert.equal(r.status,'PASS');}assert.equal(count,100);}));
const source={};for(const dir of ['src','scripts'])for(const f of readdirSync(new URL(`../${dir}/`,import.meta.url)).sort())if(/\.(js|mjs)$/.test(f))source[`${dir}/${f}`]=sha(readFileSync(new URL(`../${dir}/${f}`,import.meta.url)));
console.log(JSON.stringify({schema:1,measured_at:new Date().toISOString(),version:JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version,environment:{node:process.version,os:platform(),kernel:release(),architecture:arch(),cpu:cpus()[0]?.model,logical_cpu_count:cpus().length,memory_bytes:totalmem(),process_peak_rss_kib:process.resourceUsage().maxRSS},method:'Sequential warm in-process measurements; nearest-rank percentiles; assertions included; CPU-only synthetic fixtures; process peak RSS across entire suite, not per workload.',source_sha256:source,results},null,2));
