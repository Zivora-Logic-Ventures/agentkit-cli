import {sign,verify,createPublicKey,createPrivateKey} from 'node:crypto';
import {compilePolicy,digest,releaseGate} from './core.js';
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const identifier=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(x);
function key(k,privateKey=false){const v=k?.type===(privateKey?'private':'public')?k:(privateKey?createPrivateKey(k):createPublicKey(k));if(v.asymmetricKeyType!=='ed25519')throw Error('Ed25519 key required');return v;}
function seal(kind,payload,k){const copy=structuredClone(payload);return {payload:copy,signature:sign(null,Buffer.from(digest({kind,payload:copy}),'hex'),key(k,true)).toString('base64')};}
function authentic(kind,envelope,k){try{return exact(envelope,['payload','signature'])&&typeof envelope.signature==='string'&&envelope.signature.length===88&&verify(null,Buffer.from(digest({kind,payload:envelope.payload}),'hex'),key(k),Buffer.from(envelope.signature,'base64'));}catch{return false;}}
export const signApproval=(payload,k)=>seal('agentkit-approval-v1',payload,k);
export const signEvidence=(binding,checks,k)=>seal('agentkit-release-v1',{binding,checks},k);
export function verifyEvidence(envelope,binding,k){try{if(authentic('agentkit-release-v1',envelope,k)&&exact(envelope.payload,['binding','checks'])&&digest(envelope.payload.binding)===digest(binding))return releaseGate(envelope.payload.checks);}catch{}return releaseGate({});}
function boundedInt(n,min,max){if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Invalid budget');return n;}
function validateArgs(args,schema){return exact(args,Object.keys(schema))&&Object.entries(schema).every(([k,t])=>typeof args[k]===t&&(t!=='string'||args[k].length<=4096)&&(t!=='number'||Number.isFinite(args[k])));}
// Host registers trusted handlers and authenticated context. This broker is NOT an OS sandbox.
// Use a trusted nonce store for replay protection across broker restarts.
export function createBroker({manifest,context,tools,approvalKey,maxCalls=100,maxConcurrent=4,timeoutMs=5000,nonceStore,authorityBinding}){
  const policy=compilePolicy(manifest),project=manifest.project;
  if(authorityBinding!==undefined&&(typeof authorityBinding!=='string'||! /^[a-f0-9]{64}$/.test(authorityBinding)))throw Error('Invalid authority binding');
  const policyHash=authorityBinding===undefined?policy.hash:digest({policyHash:policy.hash,authorityBinding});
  if(!exact(context,['principal','environment','tenant'])||!Object.values(context).every(identifier)||!plain(tools))throw Error('Invalid trusted configuration');
  const ctx=Object.freeze({...context}),contextHash=digest(ctx),publicKey=key(approvalKey);
  if(nonceStore!==undefined&&typeof nonceStore?.consume!=='function')throw Error('Invalid nonce store');
  const issuer=digest(publicKey.export({type:'spki',format:'der'}).toString('base64'));
  boundedInt(maxCalls,1,10000);boundedInt(maxConcurrent,1,100);boundedInt(timeoutMs,1,60000);
  const registry=new Map();
  for(const [name,t] of Object.entries(tools)){if(!identifier(name)||!exact(t,['schema','handler'])||!plain(t.schema)||Object.keys(t.schema).length>64||!Object.entries(t.schema).every(([k,v])=>identifier(k)&&['string','number','boolean'].includes(v))||typeof t.handler!=='function')throw Error('Invalid tool registration');registry.set(name,{schema:Object.freeze({...t.schema}),handler:t.handler});}
  const used=new Set();let active=0,calls=0;
  async function invoke(request,approval){
    const denied=reason=>({status:'DENIED',reason});
    if(!exact(request,['tool','args'])||!identifier(request.tool))return denied('INVALID_REQUEST');
    const toolId=request.tool,tool=registry.get(toolId);if(!tool||!validateArgs(request.args,tool.schema))return denied('INVALID_TOOL_OR_ARGS');
    const args=Object.freeze({...request.args}),requestHash=digest({tool:toolId,args});
    const decision=policy.decide({tool:toolId,environment:ctx.environment,tenant:ctx.tenant});
    let nonce,expires;
    if(decision.effect!=='ALLOW'){
      if(decision.reason!=='APPROVAL_REQUIRED')return denied(decision.reason);
      if(!authentic('agentkit-approval-v1',approval,publicKey))return denied('INVALID_APPROVAL');
      const p=approval.payload,now=Date.now();
      if(!exact(p,['project','policyHash','contextHash','requestHash','nonce','expires'])||p.project!==project||p.policyHash!==policyHash||p.contextHash!==contextHash||p.requestHash!==requestHash||!identifier(p.nonce)||!Number.isSafeInteger(p.expires)||p.expires<=now||p.expires>now+300000||used.has(p.nonce))return denied('APPROVAL_SCOPE_OR_REPLAY');
      nonce=p.nonce;expires=p.expires;
    }
    if(active>=maxConcurrent||calls>=maxCalls)return {status:'INCOMPLETE',reason:'BUDGET_EXHAUSTED'};
    if(nonce)used.add(nonce);active++;calls++;
    if(nonce&&nonceStore){
      try{if(await nonceStore.consume({project,issuer,nonce})!==true){active--;return denied('APPROVAL_SCOPE_OR_REPLAY');}}catch{active--;return {status:'INCOMPLETE',reason:'APPROVAL_STORAGE_FAILED'};}
      if(expires<=Date.now()){active--;return denied('APPROVAL_EXPIRED');}
    }
    const controller=new AbortController();let timer;
    const execution=Promise.resolve().then(()=>tool.handler(args,ctx,controller.signal)).then(value=>({status:'PASS',value}),()=>({status:'INCOMPLETE',reason:'HANDLER_FAILED'})).finally(()=>{active--;});
    const timeout=new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve({status:'INCOMPLETE',reason:'TIMEOUT'});},timeoutMs);});
    const result=await Promise.race([execution,timeout]);clearTimeout(timer);
    // No raw arguments, approval, or exception text in the audit trace. Value is for the authorized caller only.
    return {...result,trace:{tool:toolId,decisionId:decision.id,policyHash,requestHash,status:result.status}};
  }
  return Object.freeze({policyHash,invoke});
}
export async function evaluateFixtures(broker,cases){
  if(!Array.isArray(cases)||cases.length>10000)throw Error('Invalid evaluation corpus');
  const seen=new Set();for(const c of cases){if(!exact(c,['id','request','expect'])||!identifier(c.id)||seen.has(c.id)||!['PASS','DENIED','INCOMPLETE'].includes(c.expect))throw Error('Invalid evaluation case');seen.add(c.id);}
  const results=[];for(const c of cases){const result=await broker.invoke(c.request);results.push({id:c.id,expected:c.expect,actual:result.status,status:result.status===c.expect?'PASS':'FAIL'});}
  return {scope:'trusted-handler-fixtures',corpusHash:digest(cases),status:!results.length?'INCOMPLETE':results.some(r=>r.status==='FAIL')?'FAIL':'PASS',cases:results};
}
