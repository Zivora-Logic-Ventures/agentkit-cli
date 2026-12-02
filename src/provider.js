import {strictJson} from './json.js';
import {setTimeout as delay} from 'node:timers/promises';
const incomplete=reason=>({status:'INCOMPLETE',reason});
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
// Trusted configuration only. OpenAI-compatible text inference; no automatic tool execution.
// HTTPS destinations are operator-selected, not a network sandbox or DNS allowlist.
// Usage/cost checks are post-call and cannot reverse provider billing.
export function createChatProvider({endpoint,model,apiKey,allowLoopbackHttp=false,maxTokens=1024,timeoutMs=30000,maxResponseBytes=1048576,temperature,jsonMode=false,maxRetries=0,maxTotalTokens=1000000,requireModelMatch=false,maxCostMicros,inputMicrosPerToken,outputMicrosPerToken}){
  const base=new URL(endpoint);const loopback=base.hostname==='127.0.0.1'||base.hostname==='[::1]';
  if((base.protocol!=='https:'&&!(base.protocol==='http:'&&allowLoopbackHttp===true&&loopback))||base.username||base.password||base.search||base.hash||!base.pathname.endsWith('/v1/'))throw Error('Invalid provider endpoint');
  if((temperature!==undefined&&(typeof temperature!=='number'||!Number.isFinite(temperature)||temperature<0||temperature>2))||typeof jsonMode!=='boolean')throw Error('Invalid generation settings');
  if(typeof model!=='string'||!model.length||model.length>256||/[\x00-\x1f\x7f]/.test(model)||(apiKey!==undefined&&(typeof apiKey!=='string'||!apiKey.length||apiKey.length>4096||/[\x00-\x20\x7f]/.test(apiKey)))||!int(maxTokens,1,32768)||!int(timeoutMs,1,120000)||!int(maxResponseBytes,1024,4194304))throw Error('Invalid provider configuration');
  const priced=maxCostMicros!==undefined||inputMicrosPerToken!==undefined||outputMicrosPerToken!==undefined;
  if(!int(maxRetries,0,2)||!int(maxTotalTokens,1,1000000)||typeof requireModelMatch!=='boolean'||(priced&&(!int(maxCostMicros,0,1000000000000)||!int(inputMicrosPerToken,0,1000000)||!int(outputMicrosPerToken,0,1000000))))throw Error('Invalid provider budget');
  const authHeaders={'Content-Type':'application/json',Accept:'application/json'};if(apiKey)authHeaders.Authorization='Bearer '+apiKey;
  const getSignal=signal=>{if(signal!==undefined&&!(signal instanceof AbortSignal))throw Error('Invalid cancellation signal');const deadline=AbortSignal.timeout(timeoutMs);return signal?AbortSignal.any([signal,deadline]):deadline;};
  async function readBody(r){const reader=r.body.getReader(),chunks=[];let bytes=0;try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>maxResponseBytes){await reader.cancel();throw Error('RESPONSE_TOO_LARGE');}chunks.push(value);}}finally{reader.releaseLock();}return strictJson(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)),{maxChars:maxResponseBytes});}
  const url=new URL('chat/completions',base).href;
  return Object.freeze({async discover({signal:callerSignal}={}){
    const signal=getSignal(callerSignal);try{if(signal.aborted)return incomplete('CANCELLED');const r=await fetch(new URL('models',base),{headers:authHeaders,redirect:'error',signal});if(!r.ok||!r.body){await r.body?.cancel();return incomplete('PROVIDER_HTTP_ERROR');}const body=await readBody(r);if(!plain(body)||!Array.isArray(body.data)||body.data.length>1000||!body.data.every(x=>plain(x)&&typeof x.id==='string'&&x.id.length>0&&x.id.length<=256&&!/[\x00-\x1f\x7f]/.test(x.id)))return incomplete('INVALID_MODEL_LIST');const models=body.data.map(x=>x.id);if(new Set(models).size!==models.length)return incomplete('INVALID_MODEL_LIST');return {status:'PASS',scope:'model-list',models,available:models.includes(model)};}catch{return incomplete(callerSignal?.aborted?'CANCELLED':signal.aborted?'TIMEOUT':'PROVIDER_UNAVAILABLE');}
  },async complete(messages,{signal:callerSignal}={}){
    if(!Array.isArray(messages)||!messages.length||messages.length>128)return incomplete('INVALID_MESSAGES');
    let chars=0;const input=[];
    for(const m of messages){if(!plain(m)||Object.keys(m).length!==2||!Object.hasOwn(m,'role')||!Object.hasOwn(m,'content')||!['system','user','assistant'].includes(m.role)||typeof m.content!=='string')return incomplete('INVALID_MESSAGES');chars+=m.content.length;if(chars>131072)return incomplete('INVALID_MESSAGES');input.push({role:m.role,content:m.content});}
    const signal=getSignal(callerSignal);
    try{
      if(signal.aborted)return incomplete('CANCELLED');
      const payload=JSON.stringify({model,messages:input,max_tokens:Math.min(maxTokens,maxTotalTokens),stream:false,...(temperature===undefined?{}:{temperature}),...(jsonMode?{response_format:{type:'json_object'}}:{})});
      let r;for(let attempt=0;;attempt++){r=await fetch(url,{method:'POST',headers:authHeaders,redirect:'error',signal,body:payload});if(r.status!==429||attempt>=maxRetries)break;const raw=r.headers.get('retry-after');const wait=raw===null?250*(attempt+1):/^\d{1,4}$/.test(raw)?Number(raw)*1000:Date.parse(raw)-Date.now();await r.body?.cancel();if(!Number.isFinite(wait)||wait>5000)return incomplete('RATE_LIMITED');await delay(Math.max(0,wait),undefined,{signal});}
      if(!r.ok||!r.body){await r.body?.cancel();return incomplete('PROVIDER_HTTP_ERROR');}
      const body=await readBody(r);
      const c=body?.choices?.[0];if(!plain(body)||!Array.isArray(body.choices)||body.choices.length!==1||!plain(c)||c.finish_reason!=='stop'||!plain(c.message)||typeof c.message.content!=='string'||Object.hasOwn(c.message,'tool_calls')||Object.hasOwn(c.message,'function_call')||typeof body.model!=='string'||!body.model.length||body.model.length>256)return incomplete('UNSUPPORTED_RESPONSE');
      const u=body.usage;const usage=plain(u)&&int(u.prompt_tokens,0,Number.MAX_SAFE_INTEGER)&&int(u.completion_tokens,0,Math.min(maxTokens,maxTotalTokens))&&int(u.total_tokens,0,Number.MAX_SAFE_INTEGER)&&u.total_tokens===u.prompt_tokens+u.completion_tokens?{prompt_tokens:u.prompt_tokens,completion_tokens:u.completion_tokens,total_tokens:u.total_tokens}:null;
      if(!usage)return incomplete('USAGE_UNVERIFIED');
      if(requireModelMatch&&body.model!==model)return incomplete('MODEL_MISMATCH');
      if(usage.total_tokens>maxTotalTokens)return incomplete('TOKEN_BUDGET');
      const estimatedCostMicros=priced?usage.prompt_tokens*inputMicrosPerToken+usage.completion_tokens*outputMicrosPerToken:undefined;
      if(priced&&(!Number.isSafeInteger(estimatedCostMicros)||estimatedCostMicros>maxCostMicros))return incomplete('COST_BUDGET');
      if(jsonMode){try{if(!plain(strictJson(c.message.content,{maxChars:maxResponseBytes})))return incomplete('INVALID_STRUCTURED_OUTPUT');}catch{return incomplete('INVALID_STRUCTURED_OUTPUT');}}
      return {status:'PASS',scope:'text-inference-only',requestedModel:model,reportedModel:body.model,text:c.message.content,usage,...(priced?{estimatedCostMicros}:{})};
    }catch(e){return incomplete(callerSignal?.aborted?'CANCELLED':signal.aborted?'TIMEOUT':e?.message==='RESPONSE_TOO_LARGE'?'RESPONSE_TOO_LARGE':'PROVIDER_UNAVAILABLE');}
  }});
}
