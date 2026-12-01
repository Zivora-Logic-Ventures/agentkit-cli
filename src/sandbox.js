import {constants} from 'node:fs';
import {lstat,open,realpath,mkdtemp,mkdir,opendir,copyFile,chmod,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {nativePlan} from './standalone.js';
import {strictJson} from './json.js';
const exec=promisify(execFile);
const env={PATH:'/usr/bin:/bin',LC_ALL:'C'};
const maxBytes=268435456,maxFiles=50000;
const incomplete=reason=>({status:'INCOMPLETE',scope:'linux-namespace-process',reason});
async function stageProject(source,dest){let bytes=0,count=0;const chunk=Buffer.alloc(65536);await mkdir(dest,{mode:0o755});
  async function walk(src,dst,depth){if(depth>64)throw Error('Depth limit');for await(const entry of await opendir(src)){if(++count>maxFiles)throw Error('File count limit');const name=entry.name;if(name==='.git'||name==='.bin'||name==='.env'||name.startsWith('.env.')||name.startsWith('.agentkit-'))continue;const from=join(src,name),to=join(dst,name),st=await lstat(from);if(st.isSymbolicLink())throw Error('Symlink not permitted');if(st.isDirectory()){await mkdir(to,{mode:0o755});await walk(from,to,depth+1);continue;}if(!st.isFile()||st.nlink!==1||st.size>67108864||bytes+st.size>maxBytes)throw Error('File limit');const input=await open(from,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));try{const checked=await input.stat();if(!checked.isFile()||checked.ino!==st.ino||checked.dev!==st.dev||checked.size!==st.size||checked.nlink!==1)throw Error('File changed');const output=await open(to,'wx',0o644);try{let total=0;while(true){const {bytesRead}=await input.read(chunk,0,chunk.length,null);if(!bytesRead)break;total+=bytesRead;bytes+=bytesRead;if(total>st.size||bytes>maxBytes)throw Error('File limit');await output.writeFile(chunk.subarray(0,bytesRead));}if(total!==st.size)throw Error('File changed');}finally{await output.close();}}finally{await input.close();}}}await walk(source,dest,0);
}
async function stageRuntime(root){const node=await realpath(process.execPath),setpriv='/usr/bin/setpriv';const binaries=[[node,'/usr/bin/node'],[setpriv,'/usr/bin/setpriv']];const libs=new Set();for(const [source,destination] of binaries){await mkdir(join(root,dirname(destination)),{recursive:true,mode:0o755});await copyFile(source,join(root,destination),constants.COPYFILE_EXCL);await chmod(join(root,destination),0o755);const {stdout}=await exec('/usr/bin/ldd',[source],{env,timeout:5000,maxBuffer:65536,encoding:'utf8'});for(const line of stdout.split('\n')){const trimmed=line.trim();if(!trimmed||/^linux-(?:vdso|gate)\.so/.test(trimmed))continue;const match=trimmed.match(/^(?:\S+\s+=>\s+)?(\/(?:lib(?:64)?|usr\/lib(?:64)?)\/[^\s]+)\s+\(0x[0-9a-f]+\)$/i);if(!match||resolve(match[1])!==match[1])throw Error('Unresolved runtime dependency');libs.add(match[1]);}}for(const lib of libs){const to=join(root,lib);await mkdir(dirname(to),{recursive:true,mode:0o755});await copyFile(await realpath(lib),to,constants.COPYFILE_EXCL);await chmod(to,0o755);}}
// Linux-only offline isolation. Requires trusted host util-linux and user namespaces.
// Project copied to private staging; no host mounts, host credentials or network namespace.
// Node permission model provides additional read-only and process restrictions.
export async function runSandboxProject(path,{timeoutMs=10000}={}){
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>60000)throw Error('Invalid timeout');if(process.platform!=='linux')return incomplete('UNSUPPORTED_PLATFORM');let root,staging;
  try{const preview=await nativePlan(path,true);if(preview.status!=='PASS')return {status:'FAIL',scope:'linux-namespace-process',reason:'PROJECT_DRIFT'};staging=await mkdtemp(join(tmpdir(),'zai-isolation-'));root=join(staging,'root');await mkdir(root,{mode:0o755});await stageProject(await realpath(path),join(root,'work'));await stageRuntime(root);
    const args=['--as=2147483648','--cpu=10','--nofile=128','--core=0','--','/usr/bin/unshare','--user','--map-root-user','--mount','--propagation','private','--net','--ipc','--pid','--fork','--kill-child=KILL','--root',root,'--wd','/work','/usr/bin/setpriv','--no-new-privs','--bounding-set=-all','--inh-caps=-all','--ambient-caps=-all','/usr/bin/node','--permission','--allow-fs-read=/work','--no-addons','--max-old-space-size=128','/work/agent.mjs'];
    const {stdout}=await exec('/usr/bin/prlimit',args,{cwd:root,env:{NO_COLOR:'1',LC_ALL:'C'},timeout:timeoutMs,killSignal:'SIGKILL',maxBuffer:1048576,encoding:'utf8'});const result=strictJson(stdout,{maxChars:1048576});if(!['PASS','FAIL','DENIED','INCOMPLETE'].includes(result?.status))return incomplete('INVALID_RESULT');return {status:result.status,scope:'linux-namespace-process'};
  }catch{return incomplete('ISOLATION_UNAVAILABLE_OR_EXECUTION_FAILED');}finally{if(staging)await rm(staging,{recursive:true,force:true}).catch(()=>{});}
}
