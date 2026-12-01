import {digest} from './core.js';
import {strictJson} from './json.js';
const plain=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(v);
const int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
async function readResponse(response,limit){
  if(!response.ok||!response.body){await response.body?.cancel();throw Error('HTTP_TOOL_FAILED');}
  const mime=(response.headers.get('content-type')??'').split(';')[0].trim().toLowerCase();
  const reader=response.body.getReader();let size=0;const chunks=[];
  try{
    if(mime!=='application/json'&&!/^application\/[a-z0-9.+-]+\+json$/.test(mime))throw Error('HTTP_TOOL_CONTENT_TYPE');
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw Error('HTTP_TOOL_RESPONSE_LIMIT');chunks.push(value);}
    return strictJson(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)),{maxChars:limit});
  }finally{try{await reader.cancel();}catch{}reader.releaseLock();}
}
// Operator owns the endpoint, method, credential and contract. Model input is only
// data, never a URL, header, method or credential. No retries after remote writes.
export function createHttpTool({endpoint,method='GET',schema,token,allowLoopbackHttp=false,timeoutMs=10000,maxResponseBytes=1048576,requestsPerMinute=60,idempotency=false}){
  const url=new URL(endpoint);
  const loopback=['127.0.0.1','[::1]'].includes(url.hostname);
  if((url.protocol!=='https:'&&!(url.protocol==='http:'&&allowLoopbackHttp===true&&loopback))||url.username||url.password||url.search||url.hash||!['GET','POST'].includes(method)||!plain(schema)||Object.keys(schema).length>64||!Object.entries(schema).every(([k,v])=>id(k)&&['string','number','boolean'].includes(v))||!int(timeoutMs,1,60000)||!int(maxResponseBytes,1024,4194304)||!int(requestsPerMinute,1,10000)||typeof idempotency!=='boolean'||(method==='POST'&&!idempotency)||(token!==undefined&&(typeof token!=='string'||!token.length||token.length>4096||/[\x00-\x20\x7f]/.test(token))))throw Error('Invalid HTTP tool configuration');
  const destination=url.href,contract=Object.freeze({...schema}),recent=[];
  return Object.freeze({schema:contract,async handler(args,context,signal){
    if(!plain(args)||Object.keys(args).length!==Object.keys(contract).length||!Object.entries(contract).every(([k,t])=>Object.hasOwn(args,k)&&typeof args[k]===t&&(t!=='string'||args[k].length<=4096)&&(t!=='number'||Number.isFinite(args[k]))))throw Error('HTTP_TOOL_ARGUMENTS');
    if(!plain(context)||!['principal','environment','tenant'].every(k=>id(context[k])))throw Error('HTTP_TOOL_CONTEXT');
    const now=performance.now();while(recent.length&&now-recent[0]>=60000)recent.shift();if(recent.length>=requestsPerMinute)throw Error('HTTP_TOOL_RATE_LIMIT');recent.push(now);
    const target=new URL(destination),headers={Accept:'application/json'};
    if(token)headers.Authorization='Bearer '+token;
    let body;
    if(method==='GET'){for(const [k,v] of Object.entries(args))target.searchParams.set(k,String(v));}
    else {headers['Content-Type']='application/json';headers['Idempotency-Key']=digest({destination,method,context:{principal:context.principal,environment:context.environment,tenant:context.tenant},args});body=JSON.stringify(args);}
    const deadline=AbortSignal.timeout(timeoutMs),abort=signal?AbortSignal.any([signal,deadline]):deadline;
    try{return await readResponse(await fetch(target,{method,headers,body,redirect:'error',signal:abort}),maxResponseBytes);}catch{throw Error(abort.aborted?'HTTP_TOOL_CANCELLED':'HTTP_TOOL_INCOMPLETE');}
  }});
}
