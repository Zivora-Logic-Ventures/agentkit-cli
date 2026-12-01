import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {strictJson} from '../src/json.js';
const modelHash='6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e',engineHash='23ad17d2052e35a7c0a16a7d84a46b3f44c0f90d8ef438e27712c1c158321024';
const sha=(v,n)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/.test(v);
const finite=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const int=v=>Number.isSafeInteger(v)&&v>=0;
function validGroup(g,inference){if(g?.status!=='PASS'||!Array.isArray(g.samples)||g.samples.length!==10||!g.samples.every((s,i)=>s?.trial===i+1&&s.status==='PASS'&&finite(s.ms)&&(inference?int(s.completionTokens)&&finite(s.completionTokensPerSecond):int(s.tokens))))return false;const sorted=g.samples.map(s=>s.ms).sort((a,b)=>a-b);return g.p50Ms===sorted[4]&&g.p95Ms===sorted[9]&&g.maxMs===sorted[9];}
// The acceptance ledger is retrieved from GitHub by the trusted qualification job,
// not provided by the agent or by an untrusted model. Closing an issue is a human review decision.
export function validateReleaseCandidate({packageJson:p,sourceCommit,artifactSha256,report:r,issues,matrixResult}){
  const checks={metadata:p?.name==='@zivora/agentkit'&&p.version==='1.0.0'&&p.private===false&&typeof p.license==='string'&&p.license.trim().length>0&&p.license!=='UNLICENSED',binding:(sha(sourceCommit,40)||sha(sourceCommit,64))&&sha(artifactSha256,64)&&r?.sourceCommit===sourceCommit&&r.artifactSha256===artifactSha256,live:r?.schema===1&&r.status==='PASS'&&r.engine==='llama.cpp b12606'&&r.model==='Qwen2.5-1.5B-Instruct Q4_K_M'&&r.modelSha256===modelHash&&r.engineArchiveSha256===engineHash&&validGroup(r.inference,true)&&validGroup(r.application,false),matrix:matrixResult==='success',acceptance:Array.isArray(issues)&&issues.length===22&&Array.from({length:22},(_,i)=>i+2).every(n=>issues.filter(x=>x?.number===n&&((x.state==='closed'&&x.state_reason==='completed')||([20,21].includes(n)&&x.state==='open'&&(x.state_reason===null||x.state_reason==='reopened')))).length===1)};
  return {schema:1,status:Object.values(checks).every(Boolean)?'PASS':'FAIL',checks};
}
async function main(){const [artifact,reportPath,issuesPath]=process.argv.slice(2);if(!artifact||!reportPath||!issuesPath||process.argv.length!==5)throw Error('Usage: release:verify ARTIFACT REPORT ISSUES');const hash=createHash('sha256');for await(const chunk of createReadStream(artifact))hash.update(chunk);const read=async path=>strictJson(await readFile(path,'utf8'));const verdict=validateReleaseCandidate({packageJson:await read('package.json'),sourceCommit:process.env.GITHUB_SHA,matrixResult:process.env.QUALIFICATION_MATRIX_RESULT,artifactSha256:hash.digest('hex'),report:await read(reportPath),issues:await read(issuesPath)});console.log(JSON.stringify(verdict,null,2));process.exitCode=verdict.status==='PASS'?0:1;}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('RELEASE_VERIFICATION_FAILED');process.exitCode=1;});
