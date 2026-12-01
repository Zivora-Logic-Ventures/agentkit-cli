import {validateManifest} from './core.js';
const tools=Object.freeze({
  echo:{schema:{text:'string'},handler:async({text})=>({text})},
  'text.uppercase':{schema:{text:'string'},handler:async({text})=>({text:text.toUpperCase()})},
  'math.sum':{schema:{a:'number',b:'number'},handler:async({a,b})=>{const sum=a+b;if(!Number.isFinite(sum))throw Error('Invalid sum');return {sum};}}
});
export const builtinNames=Object.freeze(Object.keys(tools));
export function createBuiltinRegistry(manifest){validateManifest(manifest);return Object.fromEntries(manifest.tools.filter(t=>Object.hasOwn(tools,t.id)).map(t=>[t.id,{schema:{...tools[t.id].schema},handler:tools[t.id].handler}]));}
