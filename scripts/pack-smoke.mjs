import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
const tmp = mkdtempSync(join(tmpdir(), 'agentkit-pack-'));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = (args, cwd) => execFileSync(npm, args, { cwd, encoding: 'utf8', shell: process.platform === 'win32', timeout: 120000 });
try {
  const supplied=process.argv[2];
  const dependency=process.env.AGENTKIT_OFFLINE_YAML_TARBALL;
  assert.ok(process.argv.length<=3,'Expected at most one tarball path');
  if(dependency){const lock=JSON.parse(readFileSync('package-lock.json','utf8'));const expected=lock.packages['node_modules/yaml'].integrity;const actual='sha512-'+createHash('sha512').update(readFileSync(resolve(dependency))).digest('base64');assert.equal(actual,expected,'Offline dependency integrity mismatch');}
  const artifact=supplied?resolve(supplied):join(tmp,JSON.parse(run(['pack','--json','--ignore-scripts','--pack-destination',tmp],process.cwd()))[0].filename);
  const expected = ["docs/SECURITY-CONTROLS.md","docs/ARCHITECTURE.md","docs/CLI.md","docs/DEVELOPMENT.md","docs/V1-DELIVERY.md","docs/RELEASE.md","SECURITY.md","CONTRIBUTING.md","GOVERNANCE.md","CODE_OF_CONDUCT.md","CHANGELOG.md","THIRD_PARTY_NOTICES.md","docs/BENCHMARKS.md",'README.md','examples/agentkit.yaml','examples/guard.json','examples/capabilities.json','examples/agent-demo.mjs','examples/invoice-app.mjs','package.json','src/cli.js','src/core.js','src/graph.js','src/broker.js','src/standalone.js','src/provider.js','src/agent.js','src/json.js','src/index.js','src/project.js','src/nonce.js','src/mcp.js','src/lifecycle.js','src/evaluation.js','src/trace.js','src/security.js','src/workflow.js','src/capabilities.js','src/sandbox.js','src/advisory.js','src/governance.js','src/secrets.js','src/manifest.js','src/http.js','src/oidc.js','src/distributed.js','src/application.js','src/app-template.js','src/telemetry.js','src/openapi.js','src/dataset.js','src/redteam.js','src/deep-security.js','src/sbom-formats.js','src/resolve-lock.js','src/services.js','src/deployment.js','src/policy-pack.js','src/remediation.js','src/resources.js','schemas/agentkit-v1.schema.json'];
  run(['install','--ignore-scripts','--no-audit','--no-fund','--no-package-lock','--prefix',tmp,...(dependency?['--offline',resolve(dependency)]:[]),artifact],process.cwd());
  const root=join(tmp,'node_modules','zivora-agentkit');
  const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
  if(existsSync('LICENSE'))expected.push('LICENSE');
  const files=(dir,prefix='')=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name),prefix+e.name+'/'):[prefix+e.name]);
  assert.deepEqual(files(root).sort(),expected.sort());
  assert.equal(pkg.name,'zivora-agentkit');
  const cli=join(root,pkg.bin.zai);
  const result=execFileSync(process.execPath,[cli,'doctor','--manifest',join(root,'examples','agentkit.yaml'),'-j'],{encoding:'utf8',timeout:5000});
  assert.equal(JSON.parse(result).status,'PASS');
  assert.equal(execFileSync(process.execPath,[cli,'--version'],{encoding:'utf8'}).trim(),pkg.version);
  execFileSync(process.execPath,['--input-type=module','-e',"import {runAgent, createBroker, createChatProvider} from 'zivora-agentkit'; if([runAgent,createBroker,createChatProvider].some(x=>typeof x!=='function'))process.exit(1)"],{cwd:tmp,encoding:'utf8',timeout:5000});
  execFileSync(process.execPath,[cli,'new','smoke-agent','-j'],{cwd:tmp,encoding:'utf8',timeout:5000});
  const demo=JSON.parse(execFileSync(process.execPath,[join(tmp,'smoke-agent','agent.mjs')],{cwd:tmp,encoding:'utf8',timeout:5000,env:{...process.env,AGENTKIT_MODEL_ENDPOINT:''}}));
  assert.equal(demo.status,'PASS');
  console.log('Packed artifact installation, CLI, SDK and generated agent smoke: PASS');
} finally { rmSync(tmp,{recursive:true,force:true}); }
