// Strict, bounded JSON validation before native parsing. A duplicate key is ambiguous
// even when it is escaped differently. No YAML syntax is accepted here.
export function strictJson(source,{maxChars=2097152,maxDepth=64}={}){
  if(typeof source!=='string'||source.length>maxChars)throw Error('JSON size limit');
  let i=0;const whitespace=()=>{while(i<source.length&&' \r\n\t'.includes(source[i]))i++;};
  function string(){const start=i;if(source[i++]!=='"')throw Error('Expected JSON string');while(i<source.length){const c=source[i++];if(c==='"')return JSON.parse(source.slice(start,i));if(c==='\\')i++;}throw Error('Unterminated JSON string');}
  function value(depth){
    if(depth>maxDepth)throw Error('JSON depth limit');whitespace();const c=source[i];
    if(c==='"'){string();return;}
    if(c==='{'||c==='['){const object=c==='{',end=object?'}':']',keys=object?new Set():null;i++;whitespace();if(source[i]===end){i++;return;}while(true){whitespace();if(object){const k=string();if(keys.has(k))throw Error('Duplicate JSON key');keys.add(k);whitespace();if(source[i++]!==':')throw Error('Expected colon');}value(depth+1);whitespace();if(source[i]===end){i++;return;}if(source[i++]!==',')throw Error('Expected comma');}}
    const start=i;while(i<source.length&&!',]} \r\n\t'.includes(source[i]))i++;if(i===start)throw Error('Invalid JSON value');JSON.parse(source.slice(start,i));
  }
  value(0);whitespace();if(i!==source.length)throw Error('Trailing JSON input');return JSON.parse(source);
}
