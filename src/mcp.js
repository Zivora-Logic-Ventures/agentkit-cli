import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
const clientVersion=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
import {strictJson} from './json.js';
const protocol='2026-07-28';
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(x);
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
function encoded(value){const s=String(value);return /^[\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?$/.test(s)&&!(s.startsWith('=?base64?')&&s.endsWith('?='))?s:'=?base64?'+Buffer.from(s).toString('base64')+'?=';}
function result(message,rpcId){
  if(!plain(message)||message.jsonrpc!=='2.0'||message.id!==rpcId||Object.hasOwn(message,'error')||!plain(message.result))throw Error('MCP_RESPONSE_INVALID');
  const r=message.result;if((Object.hasOwn(r,'isError')&&r.isError!==false)||Object.hasOwn(r,'inputRequests')||!Array.isArray(r.content)||r.content.length>1000||r.content.some(c=>!plain(c)||c.type!=='text'||typeof c.text!=='string'))throw Error('MCP_TOOL_INCOMPLETE');
  return r;
}
async function decode(response,rpcId,limit){
  if(!response.ok||!response.body){await response.body?.cancel();throw Error('MCP_HTTP_FAILURE');}
  const mime=(response.headers.get('content-type')??'').split(';')[0].trim().toLowerCase();
  const reader=response.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,buffer='',data=[];
  const event=()=>{if(!data.length)return null;const msg=strictJson(data.join('\n'),{maxChars:limit});data=[];if(plain(msg)&&msg.jsonrpc==='2.0'&&!Object.hasOwn(msg,'id')&&['notifications/progress','notifications/message'].includes(msg.method))return null;return result(msg,rpcId);};
  function lines(final=false){
    while(buffer.length){const i=buffer.search(/[\r\n]/);if(i<0){if(!final)break;buffer+='\n';continue;}if(!final&&buffer[i]==='\r'&&i===buffer.length-1)break;const line=buffer.slice(0,i);buffer=buffer.slice(i+(buffer[i]==='\r'&&buffer[i+1]==='\n'?2:1));if(!line){const value=event();if(value)return value;}else if(line.startsWith('data:'))data.push(line.slice(5).replace(/^ /,''));else if(line==='data')data.push('');}
    return null;
  }
  try{
    if(mime!=='application/json'&&mime!=='text/event-stream')throw Error('MCP_CONTENT_TYPE_INVALID');
    while(true){const {done,value}=await reader.read();if(done){buffer+=decoder.decode();break;}size+=value.length;if(size>limit)throw Error('MCP_RESPONSE_LIMIT');buffer+=decoder.decode(value,{stream:true});if(mime==='text/event-stream'){const value=lines();if(value)return value;}}
    if(mime==='application/json')return result(strictJson(buffer,{maxChars:limit}),rpcId);
    const last=lines(true);if(last)return last;throw Error('MCP_RESPONSE_MISSING');
  }finally{try{await reader.cancel();}catch{}reader.releaseLock();}
}
// Operator-selected 2026-07-28 tool contract. No discovery-driven permission grants,
// server-requested sampling, elicitation, retries or arbitrary server selection.
export function createMcpTool({endpoint,name,schema,token,allowLoopbackHttp=false,headerParams={},timeoutMs=30000,maxResponseBytes=1048576,requestsPerMinute=60}){
  const url=new URL(endpoint),loopback=url.hostname==='127.0.0.1'||url.hostname==='[::1]';
  if((url.protocol!=='https:'&&!(url.protocol==='http:'&&allowLoopbackHttp===true&&loopback))||url.username||url.password||url.search||url.hash||!id(name)||!plain(schema)||Object.keys(schema).length>64||!Object.entries(schema).every(([k,v])=>id(k)&&['string','number','boolean'].includes(v))||!plain(headerParams)||!int(timeoutMs,1,120000)||!int(maxResponseBytes,1024,4194304)||!int(requestsPerMinute,1,10000)||(token!==undefined&&(typeof token!=='string'||!token.length||token.length>4096||/[\x00-\x20\x7f]/.test(token))))throw Error('MCP_CONFIGURATION_INVALID');
  const names=new Set();for(const [k,v] of Object.entries(headerParams)){if(!Object.hasOwn(schema,k)||typeof v!=='string'||! /^[A-Za-z0-9_-]{1,64}$/.test(v)||names.has(v.toLowerCase()))throw Error('MCP_HEADER_CONFIGURATION_INVALID');names.add(v.toLowerCase());}
  const contract=Object.freeze({...schema}),mapping=Object.freeze({...headerParams}),destination=url.href,recent=[];
  return Object.freeze({schema:contract,async handler(args,_context,signal){
    if(!plain(args)||Object.keys(args).length!==Object.keys(contract).length||!Object.entries(contract).every(([k,t])=>Object.hasOwn(args,k)&&typeof args[k]===t&&(t!=='string'||args[k].length<=4096)&&(t!=='number'||Number.isFinite(args[k]))))throw Error('MCP_ARGUMENTS_INVALID');
    const headers={'Content-Type':'application/json',Accept:'application/json, text/event-stream','MCP-Protocol-Version':protocol,'Mcp-Method':'tools/call','Mcp-Name':name};if(token)headers.Authorization='Bearer '+token;
    for(const [k,h] of Object.entries(mapping)){if(typeof args[k]==='number'&&!Number.isSafeInteger(args[k]))throw Error('MCP_ARGUMENTS_INVALID');headers['Mcp-Param-'+h]=encoded(args[k]);}
    const now=performance.now();while(recent.length&&now-recent[0]>=60000)recent.shift();if(recent.length>=requestsPerMinute)throw Error('MCP_RATE_LIMIT');recent.push(now);
    const rpcId=randomUUID(),body=JSON.stringify({jsonrpc:'2.0',id:rpcId,method:'tools/call',params:{name,arguments:args,_meta:{'io.modelcontextprotocol/protocolVersion':protocol,'io.modelcontextprotocol/clientInfo':{name:'Zivora AgentKit',version:clientVersion},'io.modelcontextprotocol/clientCapabilities':{}}}});
    const timeout=AbortSignal.timeout(timeoutMs),abort=signal?AbortSignal.any([signal,timeout]):timeout;
    try{return await decode(await fetch(destination,{method:'POST',headers,body,redirect:'error',signal:abort}),rpcId,maxResponseBytes);}catch{throw Error(abort.aborted?'MCP_CANCELLED_OR_TIMEOUT':'MCP_TOOL_INCOMPLETE');}
  }});
}
