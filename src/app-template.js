export const applicationFiles=Object.freeze(['api.mjs','worker.mjs','migrate.mjs','client.mjs','client.d.mts','app-db.mjs','APPLICATION.md']);
export function applicationTemplate(){return {
 'app-db.mjs':`import pg from 'pg';
export function database(name='AGENTKIT_DATABASE_URL') {
  const value=process.env[name]; if(!value) throw Error('Database connection required');
  const url=new URL(value); if(!['postgres:','postgresql:'].includes(url.protocol)) throw Error('Invalid database URL');
  return new pg.Pool({connectionString:value,max:8,connectionTimeoutMillis:5000,statement_timeout:10000,query_timeout:12000});
}
`,
 'api.mjs':`import {createApplication} from 'zivora-agentkit';
import {once} from 'node:events';
import {database} from './app-db.mjs';
const pool=database(); const server=createApplication({pool});
const port=Number(process.env.PORT||8080); if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');
await pool.query('SELECT 1 FROM agentkit_jobs LIMIT 1');
server.listen(port,'127.0.0.1'); await once(server,'listening');
if(process.send){process.once('disconnect',()=>process.exit(1));process.send({type:'agentkit-ready'});}
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close(async()=>{await pool.end();}));
`,
 'worker.mjs':`import {readFile} from 'node:fs/promises';
import {generateKeyPairSync} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createBroker,createChatProvider,runAgent,parseManifest,createBuiltinRegistry,runApplicationJob} from 'zivora-agentkit';
import {database} from './app-db.mjs';
const pool=database(); const manifest=parseManifest(await readFile(new URL('./agentkit.yaml',import.meta.url),'utf8'));
const {publicKey}=generateKeyPairSync('ed25519');
let stopping=false; for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{stopping=true;});
try{await pool.query('SELECT 1 FROM agentkit_jobs LIMIT 1');
 const provider=createChatProvider({endpoint:process.env.AGENTKIT_MODEL_ENDPOINT,model:process.env.AGENTKIT_MODEL_NAME,apiKey:process.env.AGENTKIT_MODEL_API_KEY,maxTokens:512,timeoutMs:15000,jsonMode:true});
 if(process.send){process.once('disconnect',()=>process.exit(1));process.send({type:'agentkit-ready'});}
 while(!stopping){const result=await runApplicationJob({pool,run:async job=>{
 const broker=createBroker({manifest,context:{principal:job.principal,tenant:job.tenant,environment:'test'},approvalKey:publicKey,tools:createBuiltinRegistry(manifest)});
 return runAgent({broker,provider,messages:[{role:'user',content:job.prompt}],maxSteps:4,maxTokens:4096});
 }});if(result.status==='IDLE')await delay(500);}}finally{await pool.end();}
`,
 'migrate.mjs':`import {applicationSchema,postgresNonceSchema,validateLocalDatabase} from 'zivora-agentkit';
import {database} from './app-db.mjs';
const value=process.env.AGENTKIT_MIGRATION_DATABASE_URL;
if(!value||process.argv.length!==3||process.argv[2]!=='--local')throw Error('Explicit local migration required');
validateLocalDatabase(value);
const pool=database('AGENTKIT_MIGRATION_DATABASE_URL');try{await pool.query(applicationSchema);await pool.query(postgresNonceSchema);}finally{await pool.end();}
`,
 'client.mjs':`export {createApplicationClient} from 'zivora-agentkit';\n`,
 'client.d.mts':`export type JobResult = {status: 'PASS' | 'DENIED' | 'INCOMPLETE'; text?: string};
export type Job = {id: string; status: 'queued' | 'running' | 'done' | 'incomplete'; result?: JobResult | null};
export function createApplicationClient(options: {endpoint: string; token: string; allowLoopbackHttp?: boolean}): {submit(prompt: string): Promise<Job>; get(id: string): Promise<Job>};
`,
 'APPLICATION.md':`# Agent application

Install dependencies. Create a local PostgreSQL database named agentkit_test or agentkit_local. Set AGENTKIT_MIGRATION_DATABASE_URL to a separately authorized migration connection and run npm run db:migrate -- --local. Set AGENTKIT_DATABASE_URL to a least-privilege runtime connection. The API needs SELECT on agentkit_access and SELECT/INSERT on agentkit_jobs; the worker needs SELECT/UPDATE on agentkit_jobs. Grant permissions through your database administrator.

Provision access records with the SHA-256 hash of a randomly generated 32-byte hex bearer token, a tenant, a principal and an expiry. Never store the plaintext token in the database. The API binds to loopback; place it behind your authenticated TLS gateway for remote access. Configure a model endpoint and run npm run worker and npm run api separately, or use zai dev --trusted-local --services for numeric-loopback development databases. The service group waits for database readiness and stops both processes on cancellation. The client exports submit and get. Tool policy is read from agentkit.yaml. Configure tenant and environment permissions before exposing tools. Expired worker leases are marked incomplete rather than retried automatically.
`
};}
