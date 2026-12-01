import {strictJson} from './json.js';
const incomplete=reason=>({status:'INCOMPLETE',reason});
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
// Trusted configuration only. OpenAI-compatible text inference; no automatic tool execution.
// HTTPS destinations are operator-selected, not a network sandbox or DNS allowlist.
export function createChatProvider({endpoint,model,apiKey,allowLoopbackHttp=false,maxTokens=1024,timeoutMs=30000,maxResponseBytes=1048576,temperature,jsonMode=false}){
  const base=new URL(endpoint);const loopback=base.hostname==='127.0.0.1'||base.hostname==='[::1]';
  if((base.protocol!=='https:'&&!(base.protocol==='http:'&&allowLoopbackHttp===true&&loopback))||base.username||base.password||base.search||base.hash||!base.pathname.endsWith('/v1/'))throw Error('Invalid provider endpoint');
  if((temperature!==undefined&&(typeof temperature!=='number'||!Number.isFinite(temperature)||temperature<0||temperature>2))||typeof jsonMode!=='boolean')throw Error('Invalid generation settings');
  if(typeof model!=='string'||!model.length||model.length>256||/[\x00-\x1f\x7f]/.test(model)||(apiKey!==undefined&&(typeof apiKey!=='string'||!apiKey.length||apiKey.length>4096||/[\x00-\x20\x7f]/.test(apiKey)))||!int(maxTokens,1,32768)||!int(timeoutMs,1,120000)||!int(maxResponseBytes,1024,4194304))throw Error('Invalid provider configuration');
  const url=new URL('chat/completions',base).href;
  return Object.freeze({async complete(messages){
    if(!Array.isArray(messages)||!messages.length||messages.length>128)return incomplete('INVALID_MESSAGES');
    let chars=0;const input=[];
    for(const m of messages){if(!plain(m)||Object.keys(m).length!==2||!Object.hasOwn(m,'role')||!Object.hasOwn(m,'content')||!['system','user','assistant'].includes(m.role)||typeof m.content!=='string')return incomplete('INVALID_MESSAGES');chars+=m.content.length;if(chars>131072)return incomplete('INVALID_MESSAGES');input.push({role:m.role,content:m.content});}
    const headers={'Content-Type':'application/json',Accept:'application/json'};if(apiKey)headers.Authorization='Bearer '+apiKey;
    const signal=AbortSignal.timeout(timeoutMs);
    try{
      const r=await fetch(url,{method:'POST',headers,redirect:'error',signal,body:JSON.stringify({model,messages:input,max_tokens:maxTokens,stream:false,...(temperature===undefined?{}:{temperature}),...(jsonMode?{response_format:{type:'json_object'}}:{})})});
      if(!r.ok||!r.body){await r.body?.cancel();return incomplete('PROVIDER_HTTP_ERROR');}
      const reader=r.body.getReader();const chunks=[];let bytes=0;
      try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>maxResponseBytes){await reader.cancel();return incomplete('RESPONSE_TOO_LARGE');}chunks.push(value);}}finally{reader.releaseLock();}
      const body=strictJson(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)),{maxChars:maxResponseBytes});
      const c=body?.choices?.[0];if(!plain(body)||!Array.isArray(body.choices)||body.choices.length!==1||!plain(c)||c.finish_reason!=='stop'||!plain(c.message)||typeof c.message.content!=='string'||Object.hasOwn(c.message,'tool_calls')||Object.hasOwn(c.message,'function_call')||typeof body.model!=='string'||!body.model.length||body.model.length>256)return incomplete('UNSUPPORTED_RESPONSE');
      const u=body.usage;const usage=plain(u)&&int(u.prompt_tokens,0,Number.MAX_SAFE_INTEGER)&&int(u.completion_tokens,0,maxTokens)&&int(u.total_tokens,0,Number.MAX_SAFE_INTEGER)&&u.total_tokens===u.prompt_tokens+u.completion_tokens?{prompt_tokens:u.prompt_tokens,completion_tokens:u.completion_tokens,total_tokens:u.total_tokens}:null;
      if(!usage)return incomplete('USAGE_UNVERIFIED');
      if(jsonMode){try{if(!plain(strictJson(c.message.content,{maxChars:maxResponseBytes})))return incomplete('INVALID_STRUCTURED_OUTPUT');}catch{return incomplete('INVALID_STRUCTURED_OUTPUT');}}
      return {status:'PASS',scope:'text-inference-only',requestedModel:model,reportedModel:body.model,text:c.message.content,usage};
    }catch{return incomplete(signal.aborted?'TIMEOUT':'PROVIDER_UNAVAILABLE');}
  }});
}
