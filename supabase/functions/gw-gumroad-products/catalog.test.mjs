import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHandler,normalizeCatalog,loadCatalog} from './catalog.mjs';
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

test('follows page keys using only fixed API endpoint; removes duplicates',async()=>{
 const urls=[];
 const result=await loadCatalog(async(url,options)=>{
  urls.push(url);assert.equal(options.method,'GET');assert.equal(options.headers.Authorization,'Bearer secret');
  return json(urls.length===1?{success:true,products:[{id:'a'}],next_page_key:'x&y'}:{success:true,products:[{id:'a'},{id:'b'}]});
 },'secret');
 assert.equal(urls[1],'https://api.gumroad.com/v2/products?page_key=x%26y');
 assert.deepEqual(result.products.map(p=>p.id),['a','b']);assert.equal(result.truncated,false);
});
test('refuses foreign pagination URL',async()=>{
 let calls=0;
 const result=await loadCatalog(async()=>{calls++;return json({success:true,products:[{id:'a'}],next_page_url:'https://evil.test/v2/products?page_key=x'});},'secret');
 assert.equal(calls,1);assert.equal(result.truncated,true);
});

test('normalizes public cover, plain description and product tags without private metadata',()=>{
 const {products:[p]}=normalizeCatalog({success:true,products:[{id:'x',thumbnail_url:'https://public-files.gumroad.com/cover',description:'<p>My greeting</p>',tags:['gift'],email:'private',file_url:'private'}]});
 assert.equal(p.image_url,'https://public-files.gumroad.com/cover');assert.equal(p.description,'My greeting');assert.deepEqual(p.tags,['gift']);assert.equal(p.email,undefined);assert.equal(p.file_url,undefined);
 const {products:[bad]}=normalizeCatalog({success:true,products:[{id:'y',thumbnail_url:'https://public-files.gumroad.com/img?token=abc'}]});assert.equal(bad.image_url,undefined);
});
