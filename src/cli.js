#!/usr/bin/env node
import { open, readFile, lstat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { parseArgs } from 'node:util';
import { validateManifest, runGuard, releaseGate, digest } from './core.js';
import { capabilityOrder } from './graph.js';
import { strictJson } from './json.js';
import { parseManifest } from './manifest.js';
import { nativePlan, nativeAudit, nativeSbom } from './standalone.js';
import { createChatProvider } from './provider.js';
import { createProject, inspectProject, planRepair, applyRepair } from './project.js';
import { planUpgrade, applyUpgrade, rollbackUpgrade, planCapability, planCapabilityBatch, finalizeUpgrade, recoverUpgradeLock } from './lifecycle.js';
import { loadTrace } from './trace.js';
import { loadRunEvidence } from './telemetry.js';
import { runAdversarialSuite } from './redteam.js';
import { planResolvedUpgrade, unwrapResolvedUpgrade } from './resolve-lock.js';
import { evaluateDriver, verifyRelease, runLocalProject } from './workflow.js';
import { runSandboxProject } from './sandbox.js';
import { runLocalApplication } from './services.js';
import { planRemediation, stageRemediation } from './remediation.js';
const version=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version;
const help=`zai — Zivora AgentKit — build, test and manage AI applications
Usage: zai <command> [options] [--json]
  new NAME [--app]  Create an agent or PostgreSQL application
  add tool NAME [--project PATH] [--plan]  Add native tool capability
  add --declarations PATH --project PATH [--plan]  Add approval-required custom tool declarations
  apply --project PATH --finalize  Finalize completed transaction
  rollback --project PATH --recover-lock  Recover a dead local process lock
  diff --project PATH  Inspect managed file drift
  fix --project PATH --plan | --plan-file PATH  Restore missing known managed files
  fix --project PATH --plan --edits PATH  Plan approved isolated Git remediation
  fix --project PATH --plan-file PATH --approval PATH  Stage signed remediation
  up --project PATH --target VERSION --plan [--lockfile PATH | --resolve-lockfile]  Plan a managed SDK-version change
  apply --project PATH --plan-file PATH [--lockfile PATH]  Apply exact upgrade plan
  rollback --project PATH  Recover or revert the journaled upgrade
  trace --trace-file PATH [--binding PATH]  Inspect local or signed run evidence
  doctor  Validate the YAML or JSON agentkit manifest
  guard   Evaluate synthetic policy cases (no real tool calls)
  guard --redteam [--count N]  Exercise controlled adversarial agent/broker fixtures
  check, status  Report required release evidence; --artifact and --evidence verify a signed candidate
  graph   Order capabilities from --graph PATH
  plan, audit, sbom [--project PATH]  Native project operations
  sbom --format spdx  Export SPDX 2.3 using SOURCE_DATE_EPOCH
  audit --online  Query OSV using exact dependency names and versions
  audit --deep  Include bounded Git-history credential analysis
  dev --plan [--project PATH]  Preview local runtime
  dev --trusted-local [--project PATH]  Run trusted local agent
  dev --trusted-local --services [--project PATH]  Run local API and worker
  dev --sandbox [--project PATH]  Run offline in Linux namespaces
  eval --trusted-local --driver PATH --cases PATH --model NAME [--trials N] [--dataset-config PATH]
  ship --artifact PATH --evidence PATH [--deployment-config PATH]  Verify release and optional deployment evidence
  run     Text-only inference using --provider PATH --messages PATH
          API key from AGENTKIT_MODEL_API_KEY; explicitly configured endpoint only
  --manifest PATH  Default: agentkit.yaml
  --cases PATH     Required for guard; JSON array of synthetic cases
  -j, --json       Machine-readable results
  -q, --quiet      Suppress successful output (except JSON)
  -v, --verbose    Report safe exit diagnostics
  --dry-run        Alias for plan on supported commands
  --safe           Isolated offline dev; no trusted-local fallback
  --fast | --full  Local audit | online and history audit
  --strict         Require a passing gate (default)
  --prod           Require signed release and independent deployment confirmation
  --proof          Require signed release evidence
  -y, --yes, --yolo  Noninteractive lifecycle operations only; no policy bypass
  --version        Show installed version
Exit codes: 0 success, 1 failed gate, 2 invalid input, 3 incomplete, 4 authorization denied, 5 internal error.
run may send input to the configured model endpoint. new creates a new directory only; diff is read-only.`;
async function readJson(path,parse=strictJson) {
  const info=await lstat(path);if(!info.isFile()||info.nlink!==1||info.size>2*1024*1024)throw Error('Unsafe input');
  const f=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
  try {
    const s=await f.stat();
    if (!s.isFile()||s.nlink!==1||s.ino!==info.ino||s.dev!==info.dev||s.size>2*1024*1024) throw new Error('Invalid file');
    // Bounded read even if a file grows after stat.
    const buf=Buffer.alloc(2*1024*1024+1); let offset=0;
    while(offset<buf.length){const {bytesRead}=await f.read(buf,offset,buf.length-offset,null); if(!bytesRead)break; offset+=bytesRead;}
    if(offset===buf.length)throw new Error('Input exceeds limit');
    return parse(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,offset)));
  } finally { await f.close(); }
}
async function readDeployment(path){const d=await readJson(path);if(!d||Object.getPrototypeOf(d)!==Object.prototype||Object.keys(d).some(k=>!['endpoint','timeoutMs'].includes(k))||typeof d.endpoint!=='string')throw Error('Invalid deployment configuration');return {...d,publicKey:process.env.AGENTKIT_DEPLOYMENT_PUBLIC_KEY};}
let emitted=false,quiet=false,verbose=false;
const jsonRequested=process.argv.slice(2).some(a=>a==='--json'||a==='-j');
function emit(result,json) { emitted=true;if(!quiet||json||['FAIL','INCOMPLETE','DENIED'].includes(result.status))console.log(JSON.stringify(result.schema===undefined?{schema:1,...result}:result,null,json?0:2)); }
function normalizeFlags(v,cmd){
  quiet=v.quiet===true;verbose=v.verbose===true;delete v.quiet;delete v.verbose;
  if(v.yes||v.yolo){if(!['add','up','apply','fix','rollback'].includes(cmd))throw Error('Invalid noninteractive mode');delete v.yes;delete v.yolo;}
  if(v['dry-run']){if(!['add','up','fix','dev'].includes(cmd)||v['plan-file']||v['trusted-local']||v.sandbox||v.safe)throw Error('Invalid preview');v.plan=true;delete v['dry-run'];}
  if(v.safe){if(cmd!=='dev'||v['trusted-local']||v.plan)throw Error('Invalid safe mode');v.sandbox=true;delete v.safe;}
  if(v.fast||v.full){if(cmd!=='audit'||(v.fast&&(v.full||v.online||v.deep)))throw Error('Invalid audit mode');if(v.full){v.online=true;v.deep=true;}delete v.fast;delete v.full;}
  if(v.strict){if(!['check','audit','ship','status','guard','eval'].includes(cmd))throw Error('Invalid strict mode');delete v.strict;}
  if(v.prod||v.proof){if(!['check','ship','status'].includes(cmd)||!v.artifact||!v.evidence)throw Error('Signed artifact evidence required');if(v.prod&&!v['deployment-config'])throw Error('Independent deployment confirmation required');delete v.prod;delete v.proof;}
}
async function main() {
  let parsed;
  try { parsed=parseArgs({allowPositionals:true,options:{'resolve-lockfile':{type:'boolean'},yes:{type:'boolean',short:'y'},yolo:{type:'boolean'},'dry-run':{type:'boolean'},safe:{type:'boolean'},fast:{type:'boolean'},full:{type:'boolean'},strict:{type:'boolean'},prod:{type:'boolean'},proof:{type:'boolean'},quiet:{type:'boolean',short:'q'},verbose:{type:'boolean',short:'v'},redteam:{type:'boolean'},count:{type:'string'},app:{type:'boolean'},manifest:{type:'string'},project:{type:'string'},target:{type:'string'},'plan-file':{type:'string'},edits:{type:'string'},declarations:{type:'string'},approval:{type:'string'},lockfile:{type:'string'},'trace-file':{type:'string'},binding:{type:'string'},'trusted-local':{type:'boolean'},sandbox:{type:'boolean'},services:{type:'boolean'},online:{type:'boolean'},deep:{type:'boolean'},format:{type:'string'},finalize:{type:'boolean'},'recover-lock':{type:'boolean'},driver:{type:'string'},model:{type:'string'},trials:{type:'string'},'dataset-config':{type:'string'},artifact:{type:'string'},'deployment-config':{type:'string'},evidence:{type:'string'},cases:{type:'string'},graph:{type:'string'},provider:{type:'string'},messages:{type:'string'},plan:{type:'boolean'},json:{type:'boolean',short:'j'},help:{type:'boolean',short:'h'},version:{type:'boolean'}}}); } catch { console.error('INVALID_ARGUMENT: use zai --help'); return 2; }
  const {values:v,positionals:p}=parsed;
  if(v.help||!process.argv.slice(2).length){console.log(help);return 0;}
  if(v.version&&!p.length){console.log(version);return 0;}
  const cmd=p[0];
  try{normalizeFlags(v,cmd);}catch{return 2;}
  if(cmd==='new'||cmd==='diff'){
    if(Object.keys(v).some(k=>!['json','project',...(cmd==='new'?['app']:[])].includes(k))||(cmd==='new'?(p.length!==2||v.project!==undefined):(p.length!==1||!v.project))){console.error('INVALID_ARGUMENT: use zai --help');return 2;}
    try{const result=cmd==='new'?await createProject(process.cwd(),p[1],version,{application:v.app??false}):await inspectProject(v.project);emit(result,v.json);return result.status==='PASS'?0:1;}catch{emit({schema:1,status:'FAIL',code:'PROJECT_OPERATION_FAILED'},v.json);return 2;}
  }
  if(cmd==='add'&&v.declarations!==undefined){
    if(p.length!==1||Object.keys(v).some(k=>!['json','project','plan','declarations'].includes(k)))return 2;
    try{const root=v.project??process.cwd(),plan=await planCapabilityBatch(root,await readJson(v.declarations));emit(v.plan?plan:await applyUpgrade(root,plan),v.json);return 0;}catch{emit({status:'FAIL',code:'CAPABILITY_OPERATION_FAILED'},v.json);return 1;}
  }
  if(cmd==='add'){
    if(p.length!==3||p[1]!=='tool'||Object.keys(v).some(k=>!['json','project','plan'].includes(k)))return 2;
    try{const root=v.project??process.cwd(),plan=await planCapability(root,p[2]);emit(v.plan?plan:await applyUpgrade(root,plan),v.json);return 0;}catch{emit({status:'FAIL',code:'CAPABILITY_OPERATION_FAILED'},v.json);return 1;}
  }
  if((cmd==='apply'&&v.finalize)||(cmd==='rollback'&&v['recover-lock'])){
    const flag=cmd==='apply'?'finalize':'recover-lock';if(p.length!==1||!v.project||Object.keys(v).some(k=>!['json','project',flag].includes(k)))return 2;
    try{emit(await (cmd==='apply'?finalizeUpgrade(v.project):recoverUpgradeLock(v.project)),v.json);return 0;}catch{emit({status:'FAIL',code:'TRANSACTION_OPERATION_FAILED'},v.json);return 1;}
  }
  if(['up','apply','rollback'].includes(cmd)){
    const required={up:['project','target','plan'],apply:['project','plan-file'],rollback:['project']}[cmd];
    if(p.length!==1||required.some(k=>!v[k])||Object.keys(v).some(k=>k!=='json'&&!(k==='lockfile'&&cmd!=='rollback')&&!(k==='resolve-lockfile'&&cmd==='up')&&!required.includes(k))){console.error('INVALID_ARGUMENT: use zai --help');return 2;}
    try{if(v['resolve-lockfile']&&v.lockfile)return 2;let lockfile=v.lockfile===undefined?undefined:await readJson(v.lockfile,s=>s),result;if(cmd==='up')result=v['resolve-lockfile']?await planResolvedUpgrade(v.project,v.target):await planUpgrade(v.project,v.target,{lockfile});else if(cmd==='apply'){let plan=await readJson(v['plan-file']);if(plan?.scope==='resolved-sdk-upgrade'){if(lockfile!==undefined)return 2;({plan,lockfile}=unwrapResolvedUpgrade(plan));}result=await applyUpgrade(v.project,plan,{lockfile});}else result=await rollbackUpgrade(v.project);emit(result,v.json);return 0;}catch{emit({schema:1,status:'FAIL',code:'LIFECYCLE_OPERATION_FAILED'},v.json);return 1;}
  }
  if(cmd==='fix'&&(v.edits!==undefined||v.approval!==undefined)){
    if(p.length!==1||!v.project||Object.keys(v).some(k=>!['json','project','plan','plan-file','edits','approval'].includes(k))||Boolean(v.edits)===Boolean(v.approval)||Boolean(v.plan)!==Boolean(v.edits)||Boolean(v['plan-file'])!==Boolean(v.approval))return 2;
    try{const result=v.plan?await planRemediation(v.project,await readJson(v.edits)):await stageRemediation(v.project,await readJson(v['plan-file']),await readJson(v.approval),process.env.AGENTKIT_REMEDIATION_PUBLIC_KEY);emit(result,v.json);return 0;}catch{emit({schema:1,status:'FAIL',code:'REMEDIATION_OPERATION_FAILED'},v.json);return 1;}
  }
  if(cmd==='fix'){
    if(p.length!==1||!v.project||Boolean(v.plan)===Boolean(v['plan-file'])||Object.keys(v).some(k=>!['json','project','plan','plan-file'].includes(k)))return 2;
    try{const result=v.plan?await planRepair(v.project,version):await applyRepair(v.project,await readJson(v['plan-file']),version);emit(result,v.json);return result.status==='PASS'?0:result.status==='FAIL'?1:result.status==='DENIED'?4:3;}catch{emit({status:'FAIL',code:'REPAIR_OPERATION_FAILED'},v.json);return 1;}
  }
  if(cmd==='guard'&&v.redteam){
    if(p.length!==1||Object.keys(v).some(k=>!['redteam','count','json'].includes(k)))return 2;
    try{const r=await runAdversarialSuite({count:v.count===undefined?100:Number(v.count)});emit(r,v.json);return r.status==='PASS'?0:r.status==='FAIL'?1:3;}catch{emit({schema:1,status:'FAIL',code:'INVALID_REDTEAM_CONFIGURATION'},v.json);return 2;}
  }
  if(cmd==='trace'){
    if(p.length!==1||!v['trace-file']||Object.keys(v).some(k=>!['json','trace-file','binding'].includes(k)))return 2;
    try{if(v.binding){const r=await loadRunEvidence(v['trace-file'],await readJson(v.binding),process.env.AGENTKIT_TRACE_PUBLIC_KEY);emit(r,v.json);return r.status==='PASS'?0:r.status==='INCOMPLETE'?3:1;}emit(await loadTrace(v['trace-file']),v.json);return 0;}catch{emit({schema:1,status:'FAIL',code:'INVALID_TRACE'},v.json);return 2;}
  }
  if(cmd==='eval'||cmd==='ship'||(['check','status'].includes(cmd)&&(v.artifact!==undefined||v.evidence!==undefined))){
    const required=cmd==='eval'?['trusted-local','driver','cases','model']:['artifact','evidence'];
    const permitted=[...required,'json','manifest',...(cmd==='eval'?['trials','dataset-config']:['deployment-config'])];
    if(p.length!==1||required.some(k=>!v[k])||Object.keys(v).some(k=>!permitted.includes(k)))return 2;
    try{const manifest=await readJson(v.manifest??'agentkit.yaml',parseManifest);const result=cmd==='eval'?await evaluateDriver({manifest,corpus:await readJson(v.cases),driver:v.driver,model:v.model,datasetConfig:v['dataset-config']===undefined?undefined:await readJson(v['dataset-config']),trials:v.trials===undefined?3:Number(v.trials)}):await verifyRelease({manifest,artifact:v.artifact,evidence:await readJson(v.evidence),publicKey:process.env.AGENTKIT_RELEASE_PUBLIC_KEY,deployment:v['deployment-config']===undefined?undefined:await readDeployment(v['deployment-config'])});emit(result,v.json);return result.status==='PASS'?0:result.status==='FAIL'?1:result.status==='DENIED'?4:3;}catch{emit({schema:1,status:'FAIL',code:'WORKFLOW_INPUT_INVALID'},v.json);return 2;}
  }
  if(['plan','audit','sbom','dev'].includes(cmd)){
    if(v.services&&!v['trusted-local'])return 2;
    if(p.length!==1||Object.keys(v).some(k=>!['json','project',...(cmd==='dev'?['plan','trusted-local','sandbox','services']:cmd==='audit'?['online','deep']:cmd==='sbom'?['format']:[])].includes(k))||(cmd==='dev'&&(['plan','trusted-local','sandbox'].filter(k=>v[k]).length!==1)))return 2;
    try{const root=v.project??process.cwd();if(cmd==='dev'&&v.services){const controller=new AbortController(),stop=()=>controller.abort();process.once('SIGINT',stop);process.once('SIGTERM',stop);try{const r=await runLocalApplication(root,{signal:controller.signal,onReady:()=>console.error('Local services ready')});emit(r,v.json);return r.status==='PASS'?0:3;}finally{process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);}}const result=cmd==='audit'?await nativeAudit(root,{online:v.online??false,history:v.deep??false}):cmd==='sbom'?await nativeSbom(root,{format:v.format??'cyclonedx',sourceDateEpoch:/^\d+$/.test(process.env.SOURCE_DATE_EPOCH??'')?Number(process.env.SOURCE_DATE_EPOCH):undefined}):cmd==='dev'&&v.sandbox?await runSandboxProject(root):cmd==='dev'&&v['trusted-local']?await runLocalProject(root):await nativePlan(root,cmd==='dev');emit(result,v.json);return result.status==='PASS'?0:result.status==='FAIL'?1:result.status==='DENIED'?4:3;}catch{emit({schema:1,status:'FAIL',code:'NATIVE_PROJECT_OPERATION_FAILED'},v.json);return 2;}
  }
  const allowed={doctor:[],guard:['cases'],check:[],status:[],graph:['graph'],run:['provider','messages']};
  const specific=['cases','graph','provider','messages','plan'];
  if(['resolve-lockfile','redteam','count','binding','app','lockfile','trusted-local','sandbox','services','online','deep','format','driver','model','trials','dataset-config','artifact','evidence','deployment-config','edits','approval','declarations','finalize','recover-lock'].some(k=>v[k]!==undefined)||v['trace-file']!==undefined||v.project!==undefined||v.target!==undefined||v['plan-file']!==undefined||p.length!==1||!Object.hasOwn(allowed,cmd)||specific.some(k=>Boolean(v[k])!==allowed[cmd].includes(k))){console.error('INVALID_ARGUMENT: use zai --help');return 2;}
  if(['graph','run'].includes(cmd)){
    let result;
    try{
      if(cmd==='graph')result={schema:1,status:'PASS',scope:'capability-order-only',order:capabilityOrder(await readJson(v.graph))};
      else if(cmd==='run'){
        const config=await readJson(v.provider),messages=await readJson(v.messages);
        if(!config||Object.getPrototypeOf(config)!==Object.prototype||Object.keys(config).some(k=>!['endpoint','model','allowLoopbackHttp','maxTokens','timeoutMs','maxResponseBytes','temperature','jsonMode','maxRetries','maxTotalTokens','requireModelMatch','maxCostMicros','inputMicrosPerToken','outputMicrosPerToken'].includes(k)))throw Error('Invalid provider config');
        result=await createChatProvider({...config,apiKey:process.env.AGENTKIT_MODEL_API_KEY}).complete(messages);
      }
    }catch{emit({schema:1,status:'FAIL',code:'INVALID_INPUT'},v.json);return 2;}
    emit(result,v.json);return result.status==='PASS'?0:result.status==='FAIL'?1:result.status==='DENIED'?4:3;
  }
  let manifest,cases;
  try {manifest=validateManifest(await readJson(v.manifest??'agentkit.yaml',parseManifest));if(cmd==='guard')cases=await readJson(v.cases);} catch {emit({schema:1,status:'FAIL',code:'INVALID_INPUT',message:'Cannot read or validate input. Use a supported YAML or JSON manifest and valid case data.'},v.json);return 2;}
  let result;
  if(cmd==='doctor')result={schema:1,status:'PASS',scope:'manifest-validation-only',manifestHash:digest(manifest)};
  if(cmd==='check'||cmd==='status')result=releaseGate({});
  if(cmd==='guard'){try{result=runGuard(manifest,cases);}catch{emit({schema:1,status:'FAIL',code:'INVALID_CASES'},v.json);return 2;}}
  emit(result,v.json);return result.status==='PASS'?0:result.status==='FAIL'?1:result.status==='DENIED'?4:3;
}
main().then(code=>{if(code!==0&&!emitted&&jsonRequested)emit({schema:1,status:'FAIL',code:code===2?'INVALID_ARGUMENT':'OPERATION_FAILED'},true);if(verbose)console.error('zai exit='+code);process.exitCode=code;}).catch(()=>{if(jsonRequested&&!emitted)emit({schema:1,status:'FAIL',code:'INTERNAL_ERROR'},true);else console.error('INTERNAL_ERROR');process.exitCode=5;});
