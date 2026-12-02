import {createServer} from 'node:http';
import {createHash,randomUUID} from 'node:crypto';
import {strictJson} from './json.js';
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(x);
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const tokenOk=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const promptOk=x=>typeof x==='string'&&x.trim().length>0&&x.length<=4096;
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
export const applicationSchema=`CREATE TABLE IF NOT EXISTS agentkit_access (token_hash CHAR(64) PRIMARY KEY, tenant VARCHAR(128) NOT NULL, principal VARCHAR(128) NOT NULL, expires_at TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS agentkit_jobs (id UUID PRIMARY KEY, tenant VARCHAR(128) NOT NULL, principal VARCHAR(128) NOT NULL, prompt TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','incomplete')), lease UUID, expires_at TIMESTAMPTZ, result JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS agentkit_jobs_queue ON agentkit_jobs (created_at,id) WHERE status='queued';
CREATE INDEX IF NOT EXISTS agentkit_jobs_owner ON agentkit_jobs (tenant,principal,id);`;
function query(pool){if(typeof pool?.query!=='function')throw Error('Invalid database pool');return pool.query.bind(pool);}
const hash=x=>createHash('sha256').update(x).digest('hex');
async function readBody(req){if((req.headers['content-type']??'').split(';')[0].trim().toLowerCase()!=='application/json')throw Error('Invalid content type');let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>32768)throw Error('Request limit');chunks.push(c);}return strictJson(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)),{maxChars:32768});}
function reply(res,status,body){if(res.destroyed)return;res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));}
export function createApplication({pool}){const db=query(pool);let active=0;return createServer({requestTimeout:10000,headersTimeout:5000,maxHeaderSize:8192},async(req,res)=>{if(active>=32){reply(res,503,{error:'BUSY'});return;}active++;try{
 const path=req.url;if(req.method==='GET'&&path==='/health'){reply(res,200,{status:'ok'});return;}
 if(req.method==='GET'&&path==='/ready'){await db('SELECT 1 FROM agentkit_jobs LIMIT 1');reply(res,200,{status:'ready'});return;}
 if(!(req.method==='POST'&&path==='/jobs')&&!(req.method==='GET'&&path?.startsWith('/jobs/')&&uuid(path.slice(6)))){reply(res,404,{error:'NOT_FOUND'});return;}
 const token=req.headers.authorization?.startsWith('Bearer ')?req.headers.authorization.slice(7):null;if(!tokenOk(token)){reply(res,401,{error:'UNAUTHORIZED'});return;}
 const auth=await db('SELECT tenant,principal FROM agentkit_access WHERE token_hash = $1 AND expires_at > CURRENT_TIMESTAMP',[hash(token)]);const actor=auth.rows?.[0];if(auth.rows?.length!==1||!id(actor?.tenant)||!id(actor?.principal)){reply(res,401,{error:'UNAUTHORIZED'});return;}
 if(req.method==='POST'){let body;try{body=await readBody(req);if(!plain(body)||Object.keys(body).length!==1||!promptOk(body.prompt))throw Error();}catch{reply(res,400,{error:'INVALID_INPUT'});return;}
 const result=await db('INSERT INTO agentkit_jobs (id,tenant,principal,prompt) VALUES ($1,$2,$3,$4) RETURNING id,status',[randomUUID(),actor.tenant,actor.principal,body.prompt]);reply(res,202,result.rows[0]);return;}
 const result=await db('SELECT id,status,result FROM agentkit_jobs WHERE id = $1 AND tenant = $2 AND principal = $3',[path.slice(6),actor.tenant,actor.principal]);if(result.rows?.length!==1){reply(res,404,{error:'NOT_FOUND'});return;}reply(res,200,result.rows[0]);
 }catch{reply(res,503,{error:'SERVICE_UNAVAILABLE'});}finally{active--;}});}
// Expired work is marked incomplete, not automatically retried: a previous worker
// might already have executed an external side effect. A unique lease fences results.
export async function runApplicationJob({pool,run,leaseSeconds=120}){const db=query(pool);if(typeof run!=='function'||!Number.isSafeInteger(leaseSeconds)||leaseSeconds<1||leaseSeconds>600)throw Error('Invalid worker configuration');const lease=randomUUID();
 await db("UPDATE agentkit_jobs SET status='incomplete', lease=NULL, result=NULL WHERE status='running' AND expires_at <= CURRENT_TIMESTAMP");
 const r=await db("WITH candidate AS (SELECT id FROM agentkit_jobs WHERE status='queued' ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED) UPDATE agentkit_jobs AS j SET status='running', lease=$1, expires_at=CURRENT_TIMESTAMP + ($2 * INTERVAL '1 second') FROM candidate WHERE j.id=candidate.id RETURNING j.id,j.tenant,j.principal,j.prompt",[lease,leaseSeconds]);
 if(!r.rows?.length)return {status:'IDLE'};const job=r.rows[0];if(!uuid(job.id)||!id(job.tenant)||!id(job.principal)||!promptOk(job.prompt))throw Error('Invalid stored job');let result={status:'INCOMPLETE'};
 try{const value=await run({tenant:job.tenant,principal:job.principal,prompt:job.prompt});if(['PASS','DENIED','INCOMPLETE'].includes(value?.status)){result={status:value.status};if(value.status==='PASS'&&typeof value.text==='string'&&value.text.length<=16384)result.text=value.text;else if(value.status==='PASS')result={status:'INCOMPLETE'};}}catch{}
 const updated=await db("UPDATE agentkit_jobs SET status=$4, result = $3::jsonb, lease=NULL WHERE id=$1 AND lease = $2 AND status='running' AND expires_at > CURRENT_TIMESTAMP",[job.id,lease,JSON.stringify(result),result.status==='INCOMPLETE'?'incomplete':'done']);return {status:updated.rowCount===1?result.status:'INCOMPLETE'};
}
export function createApplicationClient({endpoint,token,allowLoopbackHttp=false}){const url=new URL(endpoint);if((url.protocol!=='https:'&&!(allowLoopbackHttp===true&&url.protocol==='http:'&&['127.0.0.1','[::1]'].includes(url.hostname)))||url.username||url.password||url.search||url.hash||url.pathname!=='/'||!tokenOk(token))throw Error('Invalid client configuration');async function request(path,body){const r=await fetch(new URL(path,url),{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok){await r.body?.cancel();throw Error('APPLICATION_HTTP_'+r.status);}const reader=r.body.getReader(),chunks=[];let bytes=0;try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>131072){await reader.cancel();throw Error('Response limit');}chunks.push(value);}}finally{reader.releaseLock();}return strictJson(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}return Object.freeze({submit(prompt){if(!promptOk(prompt))throw Error('Invalid prompt');return request('/jobs',{prompt});},get(jobId){if(!uuid(jobId))throw Error('Invalid job ID');return request('/jobs/'+jobId);}});}
