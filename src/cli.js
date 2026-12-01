#!/usr/bin/env node
import { open } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { validateManifest, runGuard, releaseGate, digest } from './core.js';
const help=`zai — Zivora AgentKit development foundation
Usage: zai <doctor|guard|check> [--manifest PATH] [--cases PATH] [--json]
  doctor  Validate the supported JSON-compatible agentkit.yaml manifest
  guard   Evaluate synthetic policy cases (no real tool calls)
  check   Report required release evidence; incomplete evidence blocks release
  --manifest PATH  Default: agentkit.yaml
  --cases PATH     Required for guard; JSON array of synthetic cases
  -j, --json       Machine-readable results
  --version        Show development version
Exit codes: 0 success, 1 failed gate, 2 invalid input, 3 incomplete, 5 internal error.
No network access or project mutations in this foundation.`;
async function readJson(path) {
  const f=await open(path,'r');
  try {
    const s=await f.stat();
    if (!s.isFile()||s.size>2*1024*1024) throw new Error('Invalid file');
    // Bounded read even if a file grows after stat.
    const buf=Buffer.alloc(2*1024*1024+1); let offset=0;
    while(offset<buf.length){const {bytesRead}=await f.read(buf,offset,buf.length-offset,null); if(!bytesRead)break; offset+=bytesRead;}
    if(offset===buf.length)throw new Error('Input exceeds limit');
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,offset)));
  } finally { await f.close(); }
}
function emit(result,json) { console.log(JSON.stringify(result,null,json?0:2)); }
async function main() {
  let parsed;
  try { parsed=parseArgs({allowPositionals:true,options:{manifest:{type:'string',default:'agentkit.yaml'},cases:{type:'string'},json:{type:'boolean',short:'j'},help:{type:'boolean',short:'h'},version:{type:'boolean'}}}); } catch { console.error('INVALID_ARGUMENT: use zai --help'); return 2; }
  const {values:v,positionals:p}=parsed;
  if(v.help||!process.argv.slice(2).length){console.log(help);return 0;}
  if(v.version&&!p.length){console.log('1.0.0-dev.0');return 0;}
  const cmd=p[0];
  if(p.length!==1||!['doctor','guard','check'].includes(cmd)||(cmd==='guard'&&!v.cases)||(cmd!=='guard'&&v.cases)){console.error('INVALID_ARGUMENT: use zai --help');return 2;}
  let manifest,cases;
  try {manifest=validateManifest(await readJson(v.manifest));if(cmd==='guard')cases=await readJson(v.cases);} catch {emit({schema:1,status:'FAIL',code:'INVALID_INPUT',message:'Cannot read or validate input. Use a supported JSON-compatible manifest and valid case data.'},v.json);return 2;}
  let result;
  if(cmd==='doctor')result={schema:1,status:'PASS',scope:'manifest-validation-only',manifestHash:digest(manifest)};
  if(cmd==='check')result=releaseGate({});
  if(cmd==='guard'){try{result=runGuard(manifest,cases);}catch{emit({schema:1,status:'FAIL',code:'INVALID_CASES'},v.json);return 2;}}
  emit(result,v.json);return result.status==='PASS'?0:result.status==='FAIL'?1:3;
}
main().then(code=>{process.exitCode=code;}).catch(()=>{console.error('INTERNAL_ERROR');process.exitCode=5;});
