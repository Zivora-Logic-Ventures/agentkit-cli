import { createHash } from 'node:crypto';

export const REQUIRED_GATES = Object.freeze(['policy','runtime','software-tests','security-audit','project-lifecycle','agent-evaluation','sbom','provenance','artifact','deployment-config']);
const identifier = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const record = value => value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
function fields(value, allowed) {
  if (!record(value) || Object.keys(value).length !== allowed.length || !allowed.every(k => Object.hasOwn(value,k))) throw new Error('Invalid object fields');
}
function id(value) { if (typeof value !== 'string' || !identifier.test(value)) throw new Error('Invalid identifier'); }
function list(value, max, validate) {
  if (!Array.isArray(value) || value.length > max) throw new Error('Invalid array');
  for (const item of value) validate(item);
}
function scopes(value) {
  list(value, 256, id);
  if (!value.length || new Set(value).size !== value.length) throw new Error('Invalid scopes');
}
export function validateManifest(value) {
  fields(value,['version','project','tools']);
  if (value.version !== 1) throw new Error('Unsupported manifest version');
  id(value.project);
  const seen = new Set();
  list(value.tools, 1000, tool => {
    fields(tool,['id','environments','tenants','approval']);
    id(tool.id);
    if (seen.has(tool.id)) throw new Error('Duplicate tool identifier');
    seen.add(tool.id);
    scopes(tool.environments); scopes(tool.tenants);
    if (!['none','required'].includes(tool.approval)) throw new Error('Invalid approval mode');
  });
  return value;
}
// Canonical JSON for the supported plain JSON data model. Reject non-JSON values.
function canonical(value, depth=0) {
  if (depth > 64) throw new Error('Maximum canonical depth exceeded');
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + Array.from(value,v=>canonical(v,depth+1)).join(',') + ']';
  if (!record(value)) throw new Error('Expected JSON data');
  return '{' + Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k],depth+1)).join(',') + '}';
}
export function digest(value) { return createHash('sha256').update(canonical(value)).digest('hex'); }
// Evaluation only; the eventual execution broker must construct environment and tenant
// from authenticated server context. Never trust an agent to supply those values.
function decision(effect,reason,policyHash=null,contextHash=null) {
  return {effect,reason,id:digest({effect,reason,policyHash,contextHash})};
}
export function compilePolicy(manifest) {
  validateManifest(manifest);
  const hash=digest(manifest);
  const index=new Map(manifest.tools.map(t=>[t.id,{environments:new Set(t.environments),tenants:new Set(t.tenants),approval:t.approval}]));
  return Object.freeze({hash,decide(request){
    let contextHash;
    try { fields(request,['tool','environment','tenant']); id(request.tool); id(request.environment); id(request.tenant); contextHash=digest(request); }
    catch { return decision('DENY','INVALID_REQUEST',hash); }
    const result=(effect,reason)=>decision(effect,reason,hash,contextHash);
    const tool=index.get(request.tool);
    if (!tool) return result('DENY','UNDECLARED_TOOL');
    if (!tool.environments.has(request.environment)) return result('DENY','ENVIRONMENT_DENIED');
    if (!tool.tenants.has(request.tenant)) return result('DENY','TENANT_DENIED');
    if (tool.approval==='required') return result('DENY','APPROVAL_REQUIRED');
    return result('ALLOW','SCOPED_PERMISSION');
  }});
}
export function decide(manifest, request) {
  let policy;
  try { policy=compilePolicy(manifest); } catch { return decision('DENY','INVALID_POLICY'); }
  return policy.decide(request);
}
// Accept only evidence from trusted internal collectors; no CLI user-supplied PASS overrides.
export function releaseGate(evidence) {
  const checks = REQUIRED_GATES.map(name=>({name,status:record(evidence)&&Object.hasOwn(evidence,name)&&['PASS','FAIL','INCOMPLETE','NOT RUN'].includes(evidence[name])?evidence[name]:'NOT RUN'}));
  const status=checks.some(c=>c.status==='FAIL')?'FAIL':checks.every(c=>c.status==='PASS')?'PASS':'INCOMPLETE';
  return {schema:1,status,checks};
}
export function runGuard(manifest,cases) {
  const policy=compilePolicy(manifest);
  const seen = new Set();
  list(cases, 10000, c=>{
    fields(c,['id','request','expect']); id(c.id);
    if (seen.has(c.id) || !['ALLOW','DENY'].includes(c.expect)) throw new Error('Invalid guard case');
    seen.add(c.id);
  });
  const results=cases.map(c=>{const decision=policy.decide(c.request); return {case:c.id,expected:c.expect,effect:decision.effect,reason:decision.reason,decisionId:decision.id,status:c.expect===decision.effect?'PASS':'FAIL'};});
  return {schema:1,status:!results.length?'INCOMPLETE':results.some(r=>r.status==='FAIL')?'FAIL':'PASS',scope:'synthetic-policy-decisions-only',results};
}
