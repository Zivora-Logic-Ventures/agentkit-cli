import {createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import {digest} from './core.js';
import {strictJson} from './json.js';
import {open,lstat,unlink} from 'node:fs/promises';
import {constants} from 'node:fs';
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(x);
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const states=['PASS','DENIED','INCOMPLETE'];
const fields=['project','sourceHash','lockfileHash','toolHash','modelHash','policyHash','configHash','corpusHash'];
function bindingOk(b){return exact(b,fields)&&id(b.project)&&fields.slice(1).every(k=>sha(b[k]));}
function signingKey(k,priv){const v=k?.type===(priv?'private':'public')?k:(priv?createPrivateKey(k):createPublicKey(k));if(v.asymmetricKeyType!=='ed25519')throw Error('Invalid signing key');return v;}
function message(p){return Buffer.from(digest({kind:'agentkit-run-evidence-v1',payload:p}),'hex');}
function normalize({run,binding,startedAt,endedAt,retentionSeconds}){
 if(!bindingOk(binding)||!int(startedAt,1,8640000000000000)||!int(endedAt,startedAt,8640000000000000)||!int(retentionSeconds,1,31536000)||!Number.isSafeInteger(endedAt+retentionSeconds*1000)||!plain(run)||!states.includes(run.status)||!int(run.usage?.total_tokens,0,33000000)||!Array.isArray(run.trace)||run.trace.length>32)throw Error('Invalid run evidence');
 const events=run.trace.map((e,i)=>{if(!exact(e,['step','tool','status','decisionId'])||e.step!==i||(e.tool!==null&&!id(e.tool))||!states.includes(e.status)||(e.decisionId!==null&&!sha(e.decisionId)))throw Error('Invalid trace event');return {...e};});
 return {schema:1,binding:{...binding},status:run.status,tokens:run.usage.total_tokens,startedAt,endedAt,retentionSeconds,expiresAt:endedAt+retentionSeconds*1000,events,edges:events.slice(1).map(e=>({from:e.step-1,to:e.step}))};
}
export function createRunEvidence({signingKey:key,...input}){const payload=normalize(input);return {payload,signature:sign(null,message(payload),signingKey(key,true)).toString('base64')};}
export function verifyRunEvidence(envelope,binding,key,{now=Date.now()}={}){try{
 if(!bindingOk(binding)||!int(now,1,8640000000000000)||!exact(envelope,['payload','signature'])||typeof envelope.signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(envelope.signature))throw Error();
 const p=envelope.payload;if(!exact(p,['schema','binding','status','tokens','startedAt','endedAt','retentionSeconds','expiresAt','events','edges'])||p.schema!==1||p.endedAt>now||digest(p.binding)!==digest(binding))throw Error();
 const canonical=normalize({run:{status:p.status,usage:{total_tokens:p.tokens},trace:p.events},binding:p.binding,startedAt:p.startedAt,endedAt:p.endedAt,retentionSeconds:p.retentionSeconds});
 if(digest(canonical)!==digest(p)||!verify(null,message(canonical),signingKey(key,false),Buffer.from(envelope.signature,'base64')))throw Error();
 if(now>=canonical.expiresAt)return {status:'INCOMPLETE',reason:'EVIDENCE_EXPIRED'};
 return {status:'PASS',evidence:canonical};
 }catch{return {status:'FAIL',reason:'EVIDENCE_INVALID'};}}
const attr=(key,value)=>({key,value:typeof value==='number'?{intValue:String(value)}:{stringValue:value}});
// OTLP logs preserve observations, not fabricated per-tool span timings. The caller
// owns the endpoint, transport credentials and retention/deletion at the receiver.
export async function exportRunEvidence({endpoint,allowLoopbackHttp=false,token,envelope,binding,publicKey,timeoutMs=5000}){
 const verified=verifyRunEvidence(envelope,binding,publicKey);if(verified.status!=='PASS')return verified;
 const url=new URL(endpoint),loopback=['127.0.0.1','[::1]'].includes(url.hostname);
 if((url.protocol!=='https:'&&!(url.protocol==='http:'&&allowLoopbackHttp===true&&loopback))||url.username||url.password||url.search||url.hash||!url.pathname.endsWith('/v1/logs')||!int(timeoutMs,1,60000)||(token!==undefined&&(typeof token!=='string'||!token.length||token.length>4096||/[\x00-\x20\x7f]/.test(token))))throw Error('Invalid OTLP destination');
 const e=verified.evidence,stamp=String(BigInt(e.endedAt)*1000000n),hash=digest(e),common=[attr('agentkit.evidence.hash',hash),attr('agentkit.status',e.status)];
 const logs=[{observedTimeUnixNano:stamp,body:{stringValue:'agentkit.run'},attributes:[...common,attr('agentkit.tokens',e.tokens),attr('agentkit.duration_ms',e.endedAt-e.startedAt),...fields.slice(1).map(k=>attr('agentkit.'+k,e.binding[k]))]},...e.events.map(event=>({observedTimeUnixNano:stamp,body:{stringValue:'agentkit.tool'},attributes:[attr('agentkit.evidence.hash',hash),attr('agentkit.step',event.step),attr('agentkit.status',event.status),...(event.tool?[attr('agentkit.tool',event.tool)]:[]),...(event.decisionId?[attr('agentkit.decision_id',event.decisionId)]:[])]}))];
 try{const r=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(timeoutMs),headers:{'Content-Type':'application/json',Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({resourceLogs:[{resource:{attributes:[attr('service.name','agentkit'),attr('agentkit.project',e.binding.project)]},scopeLogs:[{scope:{name:'zivora-agentkit'},logRecords:logs}]}]})});if(!r.ok||!r.body){await r.body?.cancel();throw Error();}const reader=r.body.getReader(),chunks=[];let n=0;try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>65536)throw Error();chunks.push(value);}}finally{try{await reader.cancel();}catch{}reader.releaseLock();}const result=strictJson(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));if(!plain(result)||Object.keys(result).some(k=>k!=='partialSuccess')||(result.partialSuccess!==undefined&&(!plain(result.partialSuccess)||!['0',0,undefined].includes(result.partialSuccess.rejectedLogRecords)||result.partialSuccess.errorMessage)))throw Error();return {status:'PASS',records:logs.length,evidenceHash:hash};}catch{return {status:'INCOMPLETE',reason:'OTLP_EXPORT_UNCONFIRMED'};}
}
export async function saveRunEvidence(path,envelope,binding,key){const r=verifyRunEvidence(envelope,binding,key);if(r.status!=='PASS')throw Error('Invalid run evidence');const f=await open(path,'wx',0o600);try{await f.writeFile(JSON.stringify({payload:r.evidence,signature:envelope.signature},null,2)+'\n');await f.sync();}finally{await f.close();}return r;}
export async function loadRunEvidence(path,binding,key){try{const before=await lstat(path);if(!before.isFile()||before.nlink!==1||before.size>65536)throw Error();const f=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));try{const info=await f.stat();if(!info.isFile()||info.nlink!==1||info.dev!==before.dev||info.ino!==before.ino||info.size>65536)throw Error();const buf=Buffer.alloc(65537);let n=0;while(n<buf.length){const {bytesRead}=await f.read(buf,n,buf.length-n,null);if(!bytesRead)break;n+=bytesRead;}if(n===buf.length)throw Error();return verifyRunEvidence(strictJson(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,n))),binding,key);}finally{await f.close();}}catch{return {status:'FAIL',reason:'EVIDENCE_INVALID'};}}
// Explicit deletion of one expired, authenticated record in a trusted storage directory.
export async function purgeExpiredRunEvidence(path,binding,key){try{const before=await lstat(path);if(!before.isFile()||before.nlink!==1||before.size>65536)return {status:'DENIED',reason:'UNSAFE_EVIDENCE_FILE'};const result=await loadRunEvidence(path,binding,key);if(result.status!=='INCOMPLETE'||result.reason!=='EVIDENCE_EXPIRED')return {status:'DENIED',reason:'RETENTION_NOT_VERIFIED'};const after=await lstat(path);if(!after.isFile()||after.nlink!==1||after.dev!==before.dev||after.ino!==before.ino||after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs)return {status:'DENIED',reason:'EVIDENCE_CHANGED'};await unlink(path);return {status:'PASS',reason:'EXPIRED_EVIDENCE_REMOVED'};}catch{return {status:'INCOMPLETE',reason:'RETENTION_DELETE_UNCONFIRMED'};}}
