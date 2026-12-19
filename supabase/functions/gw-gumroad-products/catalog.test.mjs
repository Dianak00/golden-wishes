import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHandler,normalizeCatalog} from './catalog.mjs';
const env=k=>({SUPABASE_URL:'https://project.example',SUPABASE_ANON_KEY:'anon',GUMROAD_ACCESS_TOKEN:'secret'})[k];
const req=(token='test')=>new Request('https://example.com',{method:'POST',headers:token?{Authorization:'Bearer '+token}:{}});
const json=x=>Response.json(x);
test('unauthenticated request never reaches upstream',async()=>{
 const handler=createHandler(env,()=>{throw new Error('unexpected fetch')});
 assert.equal((await handler(req(''))).status,401);
});
test('non-admin cannot reach Gumroad',async()=>{
 const calls=[];
 const handler=createHandler(env,async (url,options)=>{calls.push(url);return json(calls.length===1?{id:'user'}:false)});
 assert.equal((await handler(req())).status,403);
 assert.equal(calls.length,2);
});
test('admin accesses GET catalog only; secret and extra data never returned',async()=>{
 const calls=[];
 const handler=createHandler(env,async (url,options)=>{
  calls.push({url,options});
  return json(calls.length===1?{id:'user'}:calls.length===2?true:{success:true,products:[{id:'p',name:'Test',published:true,short_url:'https://seller.gumroad.com/l/card?x=y',email:'private'}]});
 });
 const res=await handler(req());assert.equal(res.status,200);
 assert.equal(calls[2].url,'https://api.gumroad.com/v2/products');
 assert.equal(calls[2].options.method,'GET');assert.equal(calls[2].options.headers.Authorization,'Bearer secret');
 assert.deepEqual(await res.json(),{configured:true,products:[{id:'p',name:'Test',price:'',published:true,url:'https://seller.gumroad.com/l/card'}],truncated:false});
});
test('missing secret never reaches Gumroad',async()=>{
 let calls=0;
 const handler=createHandler(k=>k==='GUMROAD_ACCESS_TOKEN'?undefined:env(k),async()=>json(++calls===1?{id:'user'}:true));
 assert.deepEqual(await (await handler(req())).json(),{configured:false,products:[]});
 assert.equal(calls,2);
});
test('filters malformed and unsafe links',()=>{
 assert.equal(normalizeCatalog({success:true,products:[{id:'x',short_url:'https://gumroad.com.evil.test/'}]}).products[0].url,null);
 assert.throws(()=>normalizeCatalog({success:false,products:[]}));
});
