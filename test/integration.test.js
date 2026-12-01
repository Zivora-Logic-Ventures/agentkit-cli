import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import { createBroker, createChatProvider, runAgent } from '../src/index.js';

test('HTTP inference to agent loop to broker: approved scope executes, unauthorized mutation does not', async () => {
  const proposals=[{type:'tool',tool:'invoice.read',args:{id:'inv-1'}},{type:'final',text:'Invoice found'},{type:'tool',tool:'invoice.delete',args:{id:'inv-1'}}];
  let requests=0,reads=0,deletes=0;
  const server=createServer(async(req,res)=>{
    let body='';for await(const c of req)body+=c;
    const input=JSON.parse(body);
    if(req.url!=='/v1/chat/completions'||req.headers.authorization!=='Bearer fixture-key'||input.model!=='fixture-model'){res.writeHead(400);res.end();return;}
    const proposal=proposals[requests++];
    if(!proposal){res.writeHead(500);res.end();return;}
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({model:'fixture-model',choices:[{message:{content:JSON.stringify(proposal)},finish_reason:'stop'}],usage:{prompt_tokens:10,completion_tokens:5,total_tokens:15}}));
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  try{
    const provider=createChatProvider({endpoint:`http://127.0.0.1:${server.address().port}/v1/`,model:'fixture-model',apiKey:'fixture-key',allowLoopbackHttp:true});
    const {publicKey}=generateKeyPairSync('ed25519');
    const broker=createBroker({manifest:{version:1,project:'invoice',tools:[{id:'invoice.read',environments:['test'],tenants:['a'],approval:'none'},{id:'invoice.delete',environments:['test'],tenants:['a'],approval:'required'}]},context:{principal:'test-user',environment:'test',tenant:'a'},approvalKey:publicKey,tools:{'invoice.read':{schema:{id:'string'},handler:async({id})=>{reads++;return {id,amount:125};}},'invoice.delete':{schema:{id:'string'},handler:async()=>{deletes++;}}}});
    const messages=[{role:'user',content:'Read invoice inv-1'}];
    const read=await runAgent({broker,provider,messages});
    assert.equal(read.status,'PASS');assert.equal(read.text,'Invoice found');assert.equal(read.usage.total_tokens,30);
    const denied=await runAgent({broker,provider,messages:[{role:'user',content:'Delete invoice inv-1'}]});
    assert.equal(denied.status,'DENIED');assert.equal(reads,1);assert.equal(deletes,0);assert.equal(requests,3);
    assert.ok(!JSON.stringify({read,denied}).includes('fixture-key'));
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
