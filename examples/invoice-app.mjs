import { generateKeyPairSync } from 'node:crypto';
import { createBroker, runAgent } from '@zivora/agentkit';

export function seedInvoices(db) {
  db.exec('CREATE TABLE invoices (tenant TEXT NOT NULL, id TEXT NOT NULL, amount_cents INTEGER NOT NULL, PRIMARY KEY (tenant,id))');
  const insert=db.prepare('INSERT INTO invoices (tenant,id,amount_cents) VALUES (?,?,?)');
  insert.run('tenant-a','INV-1',12500);
  insert.run('tenant-b','INV-2',99000);
}
// The application host supplies authenticated identity; a model cannot select a tenant.
export function createInvoiceApplication({db,tenant,principal,approvalKey=generateKeyPairSync('ed25519').publicKey,nonceStore}) {
  const manifest={version:1,project:'invoice-app',tools:[
    {id:'invoice.read',environments:['test'],tenants:[tenant],approval:'none'},
    {id:'invoice.delete',environments:['test'],tenants:[tenant],approval:'required'}
  ]};
  const lookup=db.prepare('SELECT id,amount_cents FROM invoices WHERE tenant = ? AND id = ?');
  const remove=db.prepare('DELETE FROM invoices WHERE tenant = ? AND id = ?');
  const broker=createBroker({manifest,context:{principal,tenant,environment:'test'},approvalKey,nonceStore,tools:{
    'invoice.read':{schema:{id:'string'},handler:async({id},ctx)=>{const row=lookup.get(ctx.tenant,id);return row?{found:true,id:row.id,amount_cents:row.amount_cents}:{found:false};}},
    'invoice.delete':{schema:{id:'string'},handler:async({id},ctx)=>({deleted:remove.run(ctx.tenant,id).changes===1})}
  }});
  return Object.freeze({broker,ask(provider,question){if(typeof question!=='string'||!question.length||question.length>4096)throw Error('Invalid question');return runAgent({broker,provider,maxSteps:4,maxTokens:8192,messages:[{role:'user',content:'Available tool: invoice.read with args {"id":"invoice-id"}. Use the tool for invoice lookups. After receiving its result, return final text. If asked for amount in cents, return only the integer as text. Question: '+question}]});}});
}
