import {opendir,lstat,open,realpath} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
import {strictJson} from './json.js';
import {scanJavaScript} from './deep-security.js';
const ignored=new Set(['node_modules','.git','.agentkit','coverage','dist','build']);
const eligible=n=>/\.(?:[cm]?[jt]sx?|json|ya?ml|toml|sh|py)$/i.test(n)||/^\.env(?:\.|$)/.test(n)||/^Dockerfile(?:\.|$)/i.test(n);
const maxSize=524288;
async function read(path){const s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>maxSize)throw Error('unsafe file');const f=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));try{const st=await f.stat();if(st.dev!==s.dev||st.ino!==s.ino||!st.isFile()||st.nlink!==1)throw Error('changed file');const b=Buffer.alloc(s.size+1);let n=0;while(n<b.length){const {bytesRead}=await f.read(b,n,b.length-n,null);if(!bytesRead)break;n+=bytesRead;}if(n>s.size)throw Error('size changed');return new TextDecoder('utf-8',{fatal:true}).decode(b.subarray(0,n));}finally{await f.close();}}
// Bounded, read-only heuristic checks. No execution, no network and no matched credential text.
export async function scanProject(path,{maxFiles=10000,maxEntries=50000,maxBytes=33554432}={}){
  if(![[maxFiles,50000],[maxEntries,250000],[maxBytes,134217728]].every(([n,m])=>Number.isSafeInteger(n)&&n>0&&n<=m))throw Error('invalid scan budget');
  const st=await lstat(path);if(!st.isDirectory()||st.isSymbolicLink())throw Error('unsafe root');const root=await realpath(path);
  const coverage={scanned:0,skipped:0,excluded:0,bytes:0,entries:0,astScanned:0,astSkipped:0};const findings=[];let limited=false;
  const finding=(file,line,rule,severity)=>{if(findings.length>=10000){limited=true;return;}findings.push({file,line,rule,severity});};
  async function walk(dir,prefix,depth){if(depth>32){coverage.skipped++;return;}try{for await(const e of await opendir(dir)){if(++coverage.entries>maxEntries){limited=true;return;}const file=prefix+e.name,full=join(dir,e.name);if(ignored.has(e.name)){coverage.excluded++;continue;}if(e.isSymbolicLink()){coverage.skipped++;continue;}if(e.isDirectory()){await walk(full,file+'/',depth+1);if(limited)return;continue;}if(!e.isFile()||!eligible(e.name)){coverage.excluded++;continue;}if(coverage.scanned>=maxFiles){coverage.skipped++;limited=true;return;}let text;try{text=await read(full);}catch{coverage.skipped++;continue;}const bytes=Buffer.byteLength(text);if(coverage.bytes+bytes>maxBytes){coverage.skipped++;limited=true;return;}coverage.scanned++;coverage.bytes+=bytes;
    const lines=text.split(/\r?\n/);for(let i=0;i<lines.length;i++){const line=lines[i];if(/(?:api[_-]?key|password|secret|access[_-]?token)['"]?\s*[:=]\s*['"][^\s'";]{20,}['"]/i.test(line)||(/^\.env(?:\.|$)/.test(e.name)&&/(?:api[_-]?key|password|secret|access[_-]?token)\s*=\s*[^\s'";]{20,}/i.test(line))||/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(line))finding(file,i+1,'literal-credential','high');if(/\.(?:tsx?|jsx|mts|cts)$/i.test(e.name)&&/\beval\s*\(|\bnew\s+Function\s*\(/.test(line))finding(file,i+1,'dynamic-evaluation','high');if(/^Dockerfile(?:\.|$)/i.test(e.name)){if(/^\s*FROM\s+\S+:latest(?:\s|$)/i.test(line))finding(file,i+1,'floating-container-tag','medium');if(/^\s*USER\s+(?:root|0)(?:\s|$|:)/i.test(line))finding(file,i+1,'root-container-user','high');}}
    if(/\.[cm]?js$/i.test(e.name)){const ast=scanJavaScript(text);if(ast.status==='INCOMPLETE'){coverage.astSkipped++;coverage.skipped++;}else coverage.astScanned++;for(const a of ast.findings)finding(file,a.line,a.rule,a.severity);}else if(/\.(?:tsx?|jsx|mts|cts)$/i.test(e.name)){coverage.astSkipped++;coverage.skipped++;}
    if(e.name==='package.json'){try{const pkg=strictJson(text);for(const script of ['preinstall','install','postinstall','prepare'])if(typeof pkg.scripts?.[script]==='string')finding(file,null,'install-script','medium');}catch{coverage.skipped++;}}
    if(limited)return;
  }}catch{coverage.skipped++;}}
  await walk(root,'',0);findings.sort((a,b)=>a.file<b.file?-1:a.file>b.file?1:(a.line??0)-(b.line??0)||a.rule.localeCompare(b.rule));return {schema:1,scope:'bounded-source-ast-and-heuristics',status:findings.length?'FAIL':limited||coverage.skipped?'INCOMPLETE':'PASS',coverage,limited,findings};
}
