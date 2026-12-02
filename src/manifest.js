import {parseDocument,isMap,isSeq,isScalar,isAlias} from 'yaml';
import {validateManifest} from './core.js';
import {strictJson} from './json.js';
const maxBytes=2097152;
const prohibited=new Set(['__proto__','constructor','prototype','<<']);
export function parseManifest(source){
  if(typeof source!=='string'||Buffer.byteLength(source)>maxBytes)throw Error('Manifest size limit');
  // Keep strict JSON semantics for JSON documents; YAML flow syntax is handled by the YAML parser.
  if(source.trimStart().startsWith('{')){
    let value;try{value=strictJson(source);}catch{}
    if(value!==undefined)return validateManifest(value);
  }
  const doc=parseDocument(source,{version:'1.2',schema:'core',strict:true,uniqueKeys:true,stringKeys:true,merge:false});
  if(doc.errors.length||doc.warnings.length||doc.directives?.yaml?.version!=='1.2')throw Error('Invalid YAML manifest');
  let nodes=0;
  function convert(node,depth=0){
    if(++nodes>100000||depth>64)throw Error('Manifest structure limit');
    if(node===null)return null;
    if(isAlias(node)||node.anchor||node.tag)throw Error('YAML aliases, anchors and explicit tags are disabled');
    if(isScalar(node)){
      const v=node.value;
      if(v===null||typeof v==='string'||typeof v==='boolean'||(typeof v==='number'&&Number.isFinite(v)))return v;
      throw Error('Invalid YAML scalar');
    }
    if(isSeq(node))return node.items.map(item=>convert(item,depth+1));
    if(isMap(node)){
      const value={},seen=new Set();
      for(const pair of node.items){
        if(!isScalar(pair.key)||pair.key.tag||pair.key.anchor||typeof pair.key.value!=='string'||prohibited.has(pair.key.value)||seen.has(pair.key.value))throw Error('Invalid YAML key');
        const k=pair.key.value;seen.add(k);Object.defineProperty(value,k,{value:convert(pair.value,depth+1),enumerable:true,writable:true,configurable:true});
      }
      return value;
    }
    throw Error('Invalid YAML node');
  }
  return validateManifest(convert(doc.contents));
}
