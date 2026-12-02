import {fork} from 'node:child_process';
import {realpath,lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {nativePlan} from './standalone.js';
const scope='trusted-local-service-group';
const incomplete=reason=>({status:'INCOMPLETE',scope,reason});
const allowedEnv=new Set(['AGENTKIT_DATABASE_URL','AGENTKIT_MODEL_ENDPOINT','AGENTKIT_MODEL_NAME','AGENTKIT_MODEL_API_KEY','PORT']);
export function validateLocalDatabase(value){const url=new URL(value);if(!['postgres:','postgresql:'].includes(url.protocol)||!['127.0.0.1','[::1]'].includes(url.hostname)||!/^\/(?:agentkit_test|agentkit_local)$/.test(url.pathname)||url.search||url.hash)throw Error('Explicit numeric-loopback development database required');return url;}
// Trusted local Node entrypoints only. No arbitrary command line, inherited Node flags,
// environment, shell, or production database. IPC readiness is a trusted child assertion.
export async function runLocalServices({root,entries,env={},signal,readyTimeoutMs=15000,onReady=()=>{}}){
 if(!Array.isArray(entries)||!entries.length||entries.length>8||new Set(entries).size!==entries.length||!entries.every(e=>typeof e==='string'&&/^[a-zA-Z0-9_-]+\.mjs$/.test(e))||!env||Object.getPrototypeOf(env)!==Object.prototype||Object.entries(env).some(([k,v])=>!allowedEnv.has(k)||typeof v!=='string'||v.length>4096)||signal!==undefined&&!(signal instanceof AbortSignal)||!Number.isSafeInteger(readyTimeoutMs)||readyTimeoutMs<1||readyTimeoutMs>60000||typeof onReady!=='function')throw Error('Invalid service configuration');
 if(env.AGENTKIT_DATABASE_URL)validateLocalDatabase(env.AGENTKIT_DATABASE_URL);if(signal?.aborted)return incomplete('CANCELLED');
 const st=await lstat(root);if(!st.isDirectory()||st.isSymbolicLink())throw Error('Unsafe service root');const cwd=await realpath(root);for(const entry of entries){const st=await lstat(join(cwd,entry));if(!st.isFile()||st.nlink!==1||st.isSymbolicLink())throw Error('Unsafe service entrypoint');}
 const children=[],ready=new Set();let resolveEvent;const event=new Promise(r=>{resolveEvent=r});let started=false,timer;const finish=reason=>resolveEvent(reason);const abort=()=>finish('CANCELLED');signal?.addEventListener('abort',abort,{once:true});
 try{
  timer=setTimeout(()=>finish('READINESS_TIMEOUT'),readyTimeoutMs);
  for(const entry of entries){const child=fork(join(cwd,entry),[],{cwd,env:{...env,NO_COLOR:'1',...(process.platform==='win32'&&process.env.SystemRoot?{SystemRoot:process.env.SystemRoot}:{})},execArgv:[],stdio:['ignore','ignore','ignore','ipc'],detached:process.platform!=='win32',windowsHide:true});const closed=new Promise(r=>child.once('close',r));children.push({child,closed});child.once('error',()=>finish('SERVICE_FAILED'));child.once('exit',()=>finish('SERVICE_EXITED'));child.on('message',msg=>{if(msg?.type!=='agentkit-ready'||ready.has(child))return;ready.add(child);if(ready.size===entries.length&&!started){started=true;clearTimeout(timer);try{onReady();}catch{finish('READINESS_CALLBACK_FAILED');}}});}
  if(signal?.aborted)finish('CANCELLED');const reason=await event;return reason==='CANCELLED'&&started?{status:'PASS',scope,reason:'STOPPED',services:entries.length}:incomplete(reason);
 }catch{return incomplete('SERVICE_START_FAILED');}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);for(const {child} of children){try{if(child.pid){if(process.platform==='win32')child.kill('SIGKILL');else process.kill(-child.pid,'SIGKILL');}}catch{}}await Promise.all(children.map(({closed})=>closed));}
}
export async function runLocalApplication(root,{signal,onReady}={}){const preview=await nativePlan(root,true);if(preview.status!=='PASS')return {status:'FAIL',scope,reason:'PROJECT_DRIFT'};const env={};for(const k of allowedEnv)if(process.env[k])env[k]=process.env[k];validateLocalDatabase(env.AGENTKIT_DATABASE_URL);if(!env.AGENTKIT_MODEL_ENDPOINT||!env.AGENTKIT_MODEL_NAME)throw Error('Model configuration required');return runLocalServices({root,entries:['api.mjs','worker.mjs'],env,signal,onReady});}
