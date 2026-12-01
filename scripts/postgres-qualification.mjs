import assert from 'node:assert/strict';
import {createHash,randomBytes,generateKeyPairSync} from 'node:crypto';
import {once} from 'node:events';
import pg from 'pg';
import {createApplication,createApplicationClient,runApplicationJob,createPostgresNonceStore,createBroker,runAgent,parseManifest,createBuiltinRegistry} from 'zivora-agentkit';
import {readFile} from 'node:fs/promises';
const pool=new pg.Pool({connectionString:process.env.AGENTKIT_DATABASE_URL,max:16,statement_timeout:10000,connectionTimeoutMillis:5000});
let server;
const tokens=Array.from({length:3},()=>randomBytes(32).toString('hex'));
const digest=t=>createHash('sha256').update(t).digest('hex');
try{
 const version=(await pool.query('SHOW server_version')).rows[0].server_version;
 for(let i=0;i<3;i++)await pool.query("INSERT INTO agentkit_access(token_hash,tenant,principal,expires_at) VALUES($1,$2,$3,CURRENT_TIMESTAMP + ($4 * INTERVAL '1 second'))",[digest(tokens[i]),i===1?'other':'local',i===1?'bob':'alice',i===2?-1:3600]);
 server=createApplication({pool});server.listen(0,'127.0.0.1');await once(server,'listening');const endpoint='http://127.0.0.1:'+server.address().port;
 const client=i=>createApplicationClient({endpoint,token:tokens[i],allowLoopbackHttp:true});
 const jobs=await Promise.all(Array.from({length:16},(_,i)=>client(0).submit('job '+i)));
 assert.equal(new Set(jobs.map(j=>j.id)).size,16);
 await assert.rejects(client(1).get(jobs[0].id),/404/);
 await assert.rejects(client(2).get(jobs[0].id),/401/);
 const manifest=parseManifest(await readFile('agentkit.yaml','utf8'));
 const {publicKey}=generateKeyPairSync('ed25519');
 const seen=[];
 const results=await Promise.all(jobs.map(()=>runApplicationJob({pool,run:async job=>{
   seen.push(job.prompt);assert.equal(job.tenant,'local');assert.equal(job.principal,'alice');
   const broker=createBroker({manifest,context:{tenant:job.tenant,principal:job.principal,environment:'test'},approvalKey:publicKey,tools:createBuiltinRegistry(manifest)});
   let step=0;const provider={complete:async()=>({status:'PASS',text:JSON.stringify(step++?{type:'final',text:job.prompt}:{type:'tool',tool:'echo',args:{text:job.prompt}}),usage:{total_tokens:10}})};
   return runAgent({broker,provider,messages:[{role:'user',content:job.prompt}]});
 }})));
 assert.ok(results.every(r=>r.status==='PASS'));assert.equal(new Set(seen).size,16);
 for(let i=0;i<jobs.length;i++)assert.deepEqual((await client(0).get(jobs[i].id)).result,{status:'PASS',text:'job '+i});
 const nonce={project:'demo',issuer:'a'.repeat(64),nonce:'one-time'};
 const replays=await Promise.all(Array.from({length:32},()=>createPostgresNonceStore(pool).consume(nonce)));
 assert.equal(replays.filter(Boolean).length,1);
 const stale=await client(0).submit('stale job');const expired=await runApplicationJob({pool,leaseSeconds:1,run:async()=>{await pool.query("UPDATE agentkit_jobs SET expires_at=CURRENT_TIMESTAMP - INTERVAL '1 second' WHERE id=$1",[stale.id]);return {status:'PASS',text:'stale'};}});
 assert.equal(expired.status,'INCOMPLETE');assert.equal((await runApplicationJob({pool,run:async()=>assert.fail('expired job must not retry')})).status,'IDLE');assert.equal((await client(0).get(stale.id)).status,'incomplete');
 console.log(JSON.stringify({status:'PASS',postgres:version,concurrentJobs:16,duplicateClaims:0,approvalAttempts:32,acceptedApprovals:1,crossTenant:'DENIED',expiredCredential:'DENIED',staleLease:'INCOMPLETE'},null,2));
}finally{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await pool.end();}
