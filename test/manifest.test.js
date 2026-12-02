import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parseManifest} from '../src/manifest.js';
import {digest} from '../src/core.js';
import {createProject} from '../src/project.js';
import {planCapability,applyUpgrade,rollbackUpgrade} from '../src/lifecycle.js';
const yaml='version: 1\nproject: demo\ntools:\n  - id: echo\n    environments: [test]\n    tenants:\n      - local\n    approval: none\n';
const manifest={version:1,project:'demo',tools:[{id:'echo',environments:['test'],tenants:['local'],approval:'none'}]};
test('YAML block and flow syntax and JSON share the exact same policy identity',()=>{
  assert.deepEqual(parseManifest(yaml),manifest);
  assert.deepEqual(parseManifest('{version: 1, project: demo, tools: [{id: echo, environments: [test], tenants: [local], approval: none}]}'),manifest);
  assert.equal(digest(parseManifest(yaml)),digest(parseManifest(JSON.stringify(manifest))));
});
test('ambiguous and unsafe YAML fails closed',()=>{
  for(const input of [yaml+'project: other\n',yaml.replace('id: echo','id: &a echo'),yaml.replace('approval: none','approval: *a'),yaml.replace('id: echo','id: !!str echo'),yaml.replace('approval: none','approval: !unknown none'),yaml.replace('version: 1','version: .inf'),yaml+'---\n'+yaml,'%YAML 1.1\n---\n'+yaml,yaml+'__proto__: {}\n',yaml+'<<: {}\n',yaml.replace('version: 1','version: true'),yaml.replace('approval: none','approval: required\n    approval: none'),'{"version":1,"version":2,"project":"demo","tools":[]}'])assert.throws(()=>parseManifest(input),undefined,input);
  assert.equal({}.polluted,undefined);
});
test('manifest parser rejects oversized and excessively nested input',()=>{assert.throws(()=>parseManifest(' '.repeat(2097153)));assert.throws(()=>parseManifest('version: 1\nproject: demo\ntools: '+ '['.repeat(80)+'x'+']'.repeat(80)));});
test('CLI and native lifecycle use YAML semantics, rollback preserves original bytes',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'zai-yaml-'));try{await createProject(dir,'demo');const root=join(dir,'demo');const p=join(root,'agentkit.yaml');await writeFile(p,yaml);
  const marker=join(root,'.agentkit-state.json');const state=JSON.parse(await readFile(marker,'utf8'));state.files.find(x=>x.path==='agentkit.yaml').sha256=createHash('sha256').update(yaml).digest('hex');await writeFile(marker,JSON.stringify(state));
  const cli=fileURLToPath(new URL('../src/cli.js',import.meta.url));const r=spawnSync(process.execPath,[cli,'doctor','--manifest',p,'-j'],{encoding:'utf8'});assert.equal(r.status,0,r.stdout);assert.equal(JSON.parse(r.stdout).manifestHash,digest(manifest));
  const plan=await planCapability(root,'math.sum');await applyUpgrade(root,plan);assert.equal(parseManifest(await readFile(p,'utf8')).tools.length,2);await rollbackUpgrade(root);assert.equal(await readFile(p,'utf8'),yaml);
  }finally{await rm(dir,{recursive:true,force:true});}
});
