const identifier=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const validId=v=>typeof v==='string'&&identifier.test(v);
// Kahn's algorithm with a lexicographic min-heap: O(E + V log V) time,
// O(V + E) retained graph space. Explicit caps bound node and edge counts.
export function capabilityOrder(nodes) {
  if(!Array.isArray(nodes)||nodes.length>100000)throw new Error('Invalid graph size');
  const indegree=new Map(), dependents=new Map();
  let edges=0;
  for(const node of nodes){
    if(!node||Object.getPrototypeOf(node)!==Object.prototype||Object.keys(node).length!==2||!Object.hasOwn(node,'id')||!Object.hasOwn(node,'requires')||!validId(node.id)||!Array.isArray(node.requires))throw new Error('Invalid node');
    if(indegree.has(node.id))throw new Error('Duplicate node');
    edges+=node.requires.length;if(edges>1000000)throw new Error('Graph edge budget exceeded');
    indegree.set(node.id,node.requires.length);dependents.set(node.id,[]);
  }
  for(const node of nodes){
    const seen=new Set();
    for(const dep of node.requires){
      if(!validId(dep)||!indegree.has(dep))throw new Error('Unknown dependency');
      if(seen.has(dep))throw new Error('Duplicate dependency');
      seen.add(dep);dependents.get(dep).push(node.id);
    }
  }
  const heap=[];
  function push(v){let i=heap.length;heap.push(v);while(i>0){const p=Math.floor((i-1)/2);if(heap[p]<=v)break;heap[i]=heap[p];i=p;}heap[i]=v;}
  function pop(){const first=heap[0],last=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let c=i*2+1;if(c+1<heap.length&&heap[c+1]<heap[c])c++;if(heap[c]>=last)break;heap[i]=heap[c];i=c;}heap[i]=last;}return first;}
  for(const [id,n] of indegree)if(n===0)push(id);
  const result=[];
  while(heap.length){const id=pop();result.push(id);for(const next of dependents.get(id)){const n=indegree.get(next)-1;indegree.set(next,n);if(n===0)push(next);}}
  if(result.length!==nodes.length)throw new Error('Capability graph cycle');
  return result;
}
