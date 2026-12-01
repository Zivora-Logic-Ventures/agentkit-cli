import {open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {digest} from './core.js';
import {strictJson} from './json.js';
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(x);
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const statuses=['PASS','DENIED','INCOMPLETE'];
function normalize(run,binding){if(!exact(binding,['project','policyHash','configHash'])||!id(binding.project)||!sha(binding.policyHash)||!sha(binding.configHash)||!plain(run)||!statuses.includes(run.status)||!Number.isSafeInteger(run.usage?.total_tokens)||run.usage.total_tokens<0||run.usage.total_tokens>33000000||!Array.isArray(run.trace)||run.trace.length>32)throw Error('Invalid trace');
  const events=run.trace.map((e,i)=>{if(!exact(e,['step','tool','status','decisionId'])||e.step!==i||(e.tool!==null&&!id(e.tool))||!statuses.includes(e.status)||(e.decisionId!==null&&!sha(e.decisionId)))throw Error('Invalid trace event');return {step:e.step,tool:e.tool,status:e.status,decisionId:e.decisionId};});
  return {schema:1,binding:{...binding},status:run.status,tokens:run.usage.total_tokens,events};}
// Digest detects accidental changes; this local artifact is not a signed independent attestation.
export async function saveTrace(path,run,binding){const body=normalize(run,binding),artifact={...body,hash:digest(body)};const f=await open(path,'wx',0o600);try{await f.writeFile(JSON.stringify(artifact,null,2)+'\n');await f.sync();}finally{await f.close();}return artifact;}
export async function loadTrace(path){const f=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0));try{const st=await f.stat();if(!st.isFile()||st.nlink!==1||st.size>65536)throw Error('Unsafe trace');const buf=Buffer.alloc(65537);let n=0;while(n<buf.length){const {bytesRead}=await f.read(buf,n,buf.length-n,null);if(!bytesRead)break;n+=bytesRead;}if(n===buf.length)throw Error('Trace too large');const r=strictJson(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,n)));if(!exact(r,['schema','binding','status','tokens','events','hash'])||r.schema!==1||!sha(r.hash))throw Error('Invalid trace');const body=normalize({status:r.status,usage:{total_tokens:r.tokens},trace:r.events},r.binding);if(digest(body)!==r.hash)throw Error('Trace checksum mismatch');return {...body,hash:r.hash};}finally{await f.close();}}
