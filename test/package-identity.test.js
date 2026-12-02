import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createProject} from '../src/project.js';

test('public npm identity is consistent in the package, lockfile and starter',async()=>{
  const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
  const lock=JSON.parse(await readFile(new URL('../package-lock.json',import.meta.url),'utf8'));
  assert.equal(pkg.name,'zivora-agentkit');
  assert.equal(lock.name,pkg.name);
  assert.equal(lock.packages[''].name,pkg.name);
  assert.equal(pkg.bin.zai,'./src/cli.js');
  const dir=await mkdtemp(join(tmpdir(),'zai-package-name-'));
  try{
    await createProject(dir,'demo',pkg.version);
    const starter=JSON.parse(await readFile(join(dir,'demo','package.json'),'utf8'));
    assert.deepEqual(starter.dependencies,{'zivora-agentkit':pkg.version});
    assert.match(await readFile(join(dir,'demo','agent.mjs'),'utf8'),/from 'zivora-agentkit'/);
  }finally{await rm(dir,{recursive:true,force:true});}
});
