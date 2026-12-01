import {execFile} from 'node:child_process';
import {isAbsolute} from 'node:path';
const commands=Object.freeze({launchstack:Object.freeze({plan:['plan','--json'],devPlan:['dev','--plan','--json'],audit:['audit','--json']}),toolip:Object.freeze({sbom:['sbom','--format','cyclonedx']})});
const incomplete=reason=>({status:'INCOMPLETE',reason});
// Explicit operator-provided trusted Node interpreter and installed entry point.
// No npm/npx downloads, no arbitrary command strings, no shell, no inherited secrets.
// Subprocess isolation and descendant termination are NOT guaranteed by execFile.
export async function runAdapter(config,operation){
  if(!config||!Object.hasOwn(commands,config.product)||!Object.hasOwn(commands[config.product],operation))return incomplete('UNSUPPORTED_OPERATION');
  const {node,entry,cwd,version,timeoutMs=30000}=config;
  if(![node,entry,cwd].every(x=>typeof x==='string'&&isAbsolute(x))||typeof version!=='string'||!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(version)||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>120000)return incomplete('INVALID_ADAPTER_CONFIG');
  const env={NO_COLOR:'1',CI:'1',PATH:process.env.PATH??''};
  if(process.platform==='win32'&&process.env.SystemRoot)env.SystemRoot=process.env.SystemRoot;
  const run=args=>new Promise(resolve=>execFile(node,[entry,...args],{cwd,env,timeout:timeoutMs,maxBuffer:2*1024*1024,windowsHide:true,encoding:'utf8'},(error,stdout)=>resolve(error?null:stdout)));
  const actual=await run(['--version']);if(actual===null)return incomplete('VERSION_UNAVAILABLE');
  if(actual.trim()!==version)return incomplete('VERSION_MISMATCH');
  const output=await run(commands[config.product][operation]);if(output===null)return incomplete('ADAPTER_EXECUTION_FAILED');
  try{return {status:'INCOMPLETE',reason:'SEMANTIC_VERIFICATION_REQUIRED',product:config.product,version,data:JSON.parse(output)};}catch{return incomplete('INVALID_OUTPUT');}
}
