import {lstat,realpath,open} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {digest} from './core.js';
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(v);
// A trusted local directory on a filesystem supporting exclusive creation.
// Claims are never automatically deleted: storage retention is operator-managed.
export async function openNonceStore(directory){
  const path=resolve(directory),info=await lstat(path);
  if(!info.isDirectory()||info.isSymbolicLink()||(process.platform!=='win32'&&(info.mode&0o022)!==0))throw Error('Unsafe nonce directory');
  const root=await realpath(path);
  return Object.freeze({async consume(claim){
    if(!claim||Object.getPrototypeOf(claim)!==Object.prototype||Object.keys(claim).length!==3||!Object.hasOwn(claim,'project')||!Object.hasOwn(claim,'issuer')||!Object.hasOwn(claim,'nonce')||!id(claim.project)||!id(claim.nonce)||typeof claim.issuer!=='string'||!/^[a-f0-9]{64}$/.test(claim.issuer))throw Error('Invalid claim');
    const current=await lstat(root);if(!current.isDirectory()||current.isSymbolicLink()||current.ino!==info.ino||current.dev!==info.dev)throw Error('Nonce directory changed');
    let f;try{f=await open(join(root,digest(claim)+'.used'),'wx',0o600);}catch(e){if(e.code==='EEXIST')return false;throw e;}
    try{await f.sync();}finally{await f.close();}
    if(process.platform!=='win32'){const dir=await open(root,'r');try{await dir.sync();}finally{await dir.close();}}
    return true;
  }});
}
