import {createHash,randomUUID} from 'node:crypto';
import {constants,readFileSync} from 'node:fs';
const sdkVersion=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
import {lstat,realpath,mkdir,writeFile,open,link,unlink} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {strictJson} from './json.js';
import {digest} from './core.js';
import {applicationTemplate,applicationFiles} from './app-template.js';
const managed=['.gitignore','agentkit.yaml','package.json'];
const marker='.agentkit-state.json';
const sha=data=>createHash('sha256').update(data).digest('hex');
const json=value=>JSON.stringify(value,null,2)+'\n';
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const validName=s=>typeof s==='string'&&/^[a-z][a-z0-9-]{0,62}$/.test(s)&&! /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(s);
const maxBytes=2*1024*1024;
async function boundedFile(path){
  const info=await lstat(path);if(!info.isFile()||info.isSymbolicLink()||info.size>maxBytes||info.nlink!==1)throw Error('Unsafe file');
  const f=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
  try{const st=await f.stat();if(!st.isFile()||st.ino!==info.ino||st.dev!==info.dev||st.size>maxBytes||st.nlink!==1)throw Error('Unsafe file');const buf=Buffer.alloc(maxBytes+1);let pos=0;while(pos<buf.length){const {bytesRead}=await f.read(buf,pos,buf.length-pos,null);if(!bytesRead)break;pos+=bytesRead;}if(pos>maxBytes)throw Error('File exceeds limit');return buf.subarray(0,pos);}finally{await f.close();}
}
const agent=`import {readFile} from 'node:fs/promises';
import {generateKeyPairSync} from 'node:crypto';
import {createBroker,createChatProvider,runAgent,parseManifest,createBuiltinRegistry} from 'zivora-agentkit';
const manifest=parseManifest(await readFile(new URL('./agentkit.yaml',import.meta.url),'utf8'));
const {publicKey}=generateKeyPairSync('ed25519');
const broker=createBroker({manifest,context:{principal:'local-operator',environment:'test',tenant:'local'},approvalKey:publicKey,tools:createBuiltinRegistry(manifest)});
const endpoint=process.env.AGENTKIT_MODEL_ENDPOINT;
let step=0;
const provider=endpoint?createChatProvider({endpoint,model:process.env.AGENTKIT_MODEL_NAME,apiKey:process.env.AGENTKIT_MODEL_API_KEY}):{complete:async()=>({status:'PASS',text:JSON.stringify(step++?{type:'final',text:'Echo tool completed'}:{type:'tool',tool:'echo',args:{text:'hello'}}),usage:{total_tokens:0}})};
const result=await runAgent({broker,provider,messages:[{role:'user',content:'Use the echo tool with text hello, then summarize the result.'}]});
console.log(JSON.stringify(result,null,2));
process.exitCode=result.status==='PASS'?0:3;
`;
function starterFiles(name,version,application=false){const files= {'.gitignore':'node_modules/\n.env\n.env.*\n!.env.example\n','agentkit.yaml':json({version:1,project:name,tools:[{id:'echo',environments:['test'],tenants:['local'],approval:'none'}]}),'package.json':json({name,private:true,version:'0.0.0',type:'module',scripts:{start:'node agent.mjs'},dependencies:{'zivora-agentkit':version}}),'agent.mjs':agent};if(application){const pkg=JSON.parse(files['package.json']);pkg.dependencies.pg='8.16.3';Object.assign(pkg.scripts,{api:'node api.mjs',worker:'node worker.mjs','db:migrate':'node migrate.mjs'});files['package.json']=json(pkg);Object.assign(files,applicationTemplate());}return files;}
// Exclusive creation: never replace existing files or clean up a directory on failure.
export async function createProject(parent,name,version=sdkVersion,{application=false}={}){
  if(typeof application!=='boolean'||!validName(name)||typeof version!=='string'||!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(version))throw Error('Invalid project name or version');
  const base=await realpath(parent);if(!(await lstat(base)).isDirectory())throw Error('Invalid parent');
  const root=join(base,name);await mkdir(root,{mode:0o700});
  const files=starterFiles(name,version,application);
  for(const [path,data] of Object.entries(files))await writeFile(join(root,path),data,{flag:'wx',mode:0o600});
  const state={schema:1,project:name,files:managed.map(path=>({path,sha256:sha(files[path])})),userOwned:['agent.mjs',...(application?applicationFiles:[])]};
  await writeFile(join(root,marker),json(state),{flag:'wx',mode:0o600});
  return {schema:1,status:'PASS',scope:'agentkit-starter',project:name,managed:state.files.map(x=>x.path),userOwned:state.userOwned};
}
async function projectInventory(path){
  const root=resolve(path),info=await lstat(root);if(!info.isDirectory()||info.isSymbolicLink())throw Error('Invalid project directory');
  const state=strictJson(new TextDecoder('utf-8',{fatal:true}).decode(await boundedFile(join(root,marker))));
  if(!exact(state,['schema','project','files','userOwned'])||state.schema!==1||!validName(state.project)||!Array.isArray(state.files)||state.files.length!==managed.length||!Array.isArray(state.userOwned)||![['agent.mjs'],['agent.mjs',...applicationFiles]].some(list=>digest(list)===digest(state.userOwned)))throw Error('Invalid project state');
  for(let i=0;i<managed.length;i++){const e=state.files[i];if(!exact(e,['path','sha256'])||e.path!==managed[i]||typeof e.sha256!=='string'||!/^[a-f0-9]{64}$/.test(e.sha256))throw Error('Invalid project state');}
  const files=[];for(const e of state.files){let status;try{status=sha(await boundedFile(join(root,e.path)))===e.sha256?'UNCHANGED':'CHANGED';}catch(err){status=err.code==='ENOENT'?'MISSING':'UNSAFE';}files.push({path:e.path,state:status});}
  return {root,state,report:{schema:1,status:files.every(x=>x.state==='UNCHANGED')?'PASS':'FAIL',scope:'managed-file-drift',project:state.project,files}};
}
export async function inspectProject(path){return (await projectInventory(path)).report;}
async function prepareRepair(path,version){
  if(typeof version!=='string'||!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(version))throw Error('Invalid version');
  const {root,state,report}=await projectInventory(path),base=await realpath(root),files=starterFiles(state.project,version,state.userOwned.includes('api.mjs')),restore=[],unresolved=[];
  for(const entry of report.files){if(entry.state==='UNCHANGED')continue;const expected=state.files.find(e=>e.path===entry.path);if(entry.state==='MISSING'&&sha(files[entry.path])===expected.sha256)restore.push(entry.path);else unresolved.push({path:entry.path,state:entry.state});}
  const body={schema:1,scope:'missing-managed-file-repair',root:base,project:state.project,version,status:unresolved.some(e=>e.state!=='MISSING')?'FAIL':unresolved.length?'INCOMPLETE':'PASS',inventoryHash:digest(state),restore,unresolved};
  return {plan:{...body,id:digest(body)},root:base,files};
}
export async function planRepair(path,version=sdkVersion){return (await prepareRepair(path,version)).plan;}
export async function applyRepair(path,plan,version=sdkVersion){
  const p=await prepareRepair(path,version);if(p.plan.status!=='PASS'||digest(plan)!==digest(p.plan))throw Error('Stale or unresolved repair plan');
  for(const name of p.plan.restore){const tmp=join(p.root,'.agentkit-repair-'+randomUUID());const file=await open(tmp,'wx',0o600);try{await file.writeFile(p.files[name]);await file.sync();}finally{await file.close();}try{await link(tmp,join(p.root,name));}finally{await unlink(tmp);}}
  const result=await inspectProject(p.root);return {schema:1,status:result.status,scope:p.plan.scope,id:p.plan.id,restored:p.plan.restore};
}
