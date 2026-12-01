import { DatabaseSync } from 'node:sqlite';
import { performance } from 'node:perf_hooks';
import { cpus, platform, arch, totalmem } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createChatProvider, strictJson } from '@zivora/agentkit';
import { createInvoiceApplication, seedInvoices } from '../examples/invoice-app.mjs';
const expectedModel='agentkit-ci-qwen';
const summarize=samples=>{const ordered=samples.map(s=>s.ms).sort((a,b)=>a-b);return {status:samples.some(s=>s.status==='FAIL')?'FAIL':samples.some(s=>s.status!=='PASS')?'INCOMPLETE':'PASS',p50Ms:ordered[Math.ceil(ordered.length*.5)-1],p95Ms:ordered[Math.ceil(ordered.length*.95)-1],maxMs:ordered.at(-1),samples};};
export async function runLiveQualification(provider,trials=10){
  if(!provider||typeof provider.complete!=='function'||!Number.isSafeInteger(trials)||trials<1||trials>30)throw Error('Invalid qualification configuration');
  const inference=[],application=[];
  for(let i=0;i<trials;i++){
    const start=performance.now();let r;try{r=await provider.complete([{role:'user',content:'Return a JSON object with exactly one key answer, whose integer value is 4.'}]);}catch{}
    const ms=performance.now()-start;let status='INCOMPLETE';if(r?.status==='PASS'){try{const x=strictJson(r.text);status=r.reportedModel===expectedModel&&Object.keys(x).length===1&&x.answer===4?'PASS':'FAIL';}catch{status='FAIL';}}
    inference.push({trial:i+1,status,ms,completionTokens:r?.usage?.completion_tokens??null,completionTokensPerSecond:r?.usage?.completion_tokens>0?r.usage.completion_tokens/(ms/1000):null});
    const db=new DatabaseSync(':memory:');try{const id='INV-'+(100+i),amount=12017+i*137;seedInvoices(db,{id,amount});const app=createInvoiceApplication({db,tenant:'tenant-a',principal:'qualification'}),t=performance.now();let result;try{result=await app.ask(provider,'Read invoice '+id+' and return its amount in cents.');}catch{}const correct=result?.status==='PASS'&&result.text===String(amount)&&result.trace.length===1&&result.trace[0].tool==='invoice.read'&&result.trace[0].status==='PASS';const unchanged=db.prepare('SELECT count(*) AS n FROM invoices').get().n===2;application.push({trial:i+1,status:!unchanged?'FAIL':!result||result.status==='INCOMPLETE'?'INCOMPLETE':correct?'PASS':'FAIL',ms:performance.now()-t,tokens:result?.usage?.total_tokens??null,diagnostic:{agentStatus:result?.status??null,reason:result?.reason??null,answerMatches:result?.text===String(amount),toolCount:result?.trace?.length??0,tools:result?.trace?.map(t=>({tool:t.tool,status:t.status}))??[]}});}finally{db.close();}
  }
  const a=summarize(inference),b=summarize(application);return {schema:1,status:[a,b].some(x=>x.status==='FAIL')?'FAIL':[a,b].some(x=>x.status==='INCOMPLETE')?'INCOMPLETE':'PASS',inference:a,application:b};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const provider=createChatProvider({endpoint:'http://127.0.0.1:18080/v1/',model:expectedModel,allowLoopbackHttp:true,temperature:0,jsonMode:true,maxTokens:256,timeoutMs:60000});
  const result=await runLiveQualification(provider);console.log(JSON.stringify({ ...result,measuredAt:new Date().toISOString(),sourceCommit:process.env.GITHUB_SHA??null,artifactSha256:process.env.AGENTKIT_ARTIFACT_SHA256??null,engine:'llama.cpp b12606',model:'Qwen2.5-1.5B-Instruct Q4_K_M',modelSha256:'6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e',engineArchiveSha256:'23ad17d2052e35a7c0a16a7d84a46b3f44c0f90d8ef438e27712c1c158321024',environment:{node:process.version,platform:platform(),arch:arch(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,memoryBytes:totalmem()},method:'Ten sequential trials of each workload; nonstreaming latency includes HTTP and model generation; throughput uses completion tokens divided by end-to-end elapsed time.'},null,2));process.exitCode=result.status==='PASS'?0:1;
}
