import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const tmp = mkdtempSync(join(tmpdir(), 'agentkit-pack-'));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = (args, cwd) => execFileSync(npm, args, { cwd, encoding: 'utf8', shell: process.platform === 'win32', timeout: 120000 });
try {
  const [packed] = JSON.parse(run(['pack','--json','--ignore-scripts','--pack-destination',tmp],process.cwd()));
  const expected = ['README.md','examples/agentkit.yaml','examples/guard.json','examples/capabilities.json','examples/agent-demo.mjs','examples/invoice-app.mjs','package.json','src/cli.js','src/core.js','src/graph.js','src/broker.js','src/standalone.js','src/provider.js','src/agent.js','src/json.js','src/index.js','src/project.js','src/nonce.js','src/mcp.js','src/lifecycle.js','src/evaluation.js','src/trace.js','src/security.js','src/workflow.js','src/capabilities.js','src/sandbox.js'];
  assert.deepEqual(packed.files.map(f=>f.path).sort(),expected.sort());
  run(['install','--ignore-scripts','--no-audit','--no-fund','--no-package-lock','--prefix',tmp,join(tmp,packed.filename)],process.cwd());
  const root=join(tmp,'node_modules','@zivora','agentkit');
  const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
  const cli=join(root,pkg.bin.zai);
  const result=execFileSync(process.execPath,[cli,'doctor','--manifest',join(root,'examples','agentkit.yaml'),'-j'],{encoding:'utf8',timeout:5000});
  assert.equal(JSON.parse(result).status,'PASS');
  assert.equal(execFileSync(process.execPath,[cli,'--version'],{encoding:'utf8'}).trim(),pkg.version);
  execFileSync(process.execPath,['--input-type=module','-e',"import {runAgent, createBroker, createChatProvider} from '@zivora/agentkit'; if([runAgent,createBroker,createChatProvider].some(x=>typeof x!=='function'))process.exit(1)"],{cwd:tmp,encoding:'utf8',timeout:5000});
  execFileSync(process.execPath,[cli,'new','smoke-agent','-j'],{cwd:tmp,encoding:'utf8',timeout:5000});
  const demo=JSON.parse(execFileSync(process.execPath,[join(tmp,'smoke-agent','agent.mjs')],{cwd:tmp,encoding:'utf8',timeout:5000,env:{...process.env,AGENTKIT_MODEL_ENDPOINT:''}}));
  assert.equal(demo.status,'PASS');
  console.log('Packed artifact installation, CLI, SDK and generated agent smoke: PASS');
} finally { rmSync(tmp,{recursive:true,force:true}); }
