import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { readPackage, importPackage, api } from './studio-import.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
test('private drafts only, retries do not duplicate or overwrite, changed package rejected',async()=>{
  const root=await mkdtemp(join(tmpdir(),'gw-import-')),dir=join(root,'premium-test-art-motion-v2');await mkdir(dir);
  try{
    const names=['cover.png','preview.mp4','buyer.zip'],sha256={};
    for(const name of names){const bytes=Buffer.from('fixture '+name);await writeFile(join(dir,name),bytes);sha256[name]=hash(bytes);}
    await writeFile(join(dir,'listing.json'),JSON.stringify({renderer_version:'motion-v2',status:'draft',creative_spec:{id:'test-art'},title:'Test draft',description:'Test',category:'Birthday',price_usd:2.99,keywords:['test'],sha256}));
    const pkg=await readPackage(dir);
    const products=[],assets=[],objects=new Map();let failAssociation=true;
    const call=async(path,o={})=>{
      const method=o.method||'GET';
      if(path.startsWith('/rest/v1/products?'))return products;
      if(path==='/rest/v1/products'&&method==='POST'){assert.equal(o.body.status,'draft');assert.equal(o.body.access_type,'premium');assert.equal(o.body.product_type,'Bundle');assert.equal(o.body.price,1.5);assert.equal(o.body.currency,'EUR');products.push(o.body);return;}
      if(path.startsWith('/rest/v1/assets?'))return assets;
      if(path.startsWith('/storage/v1/object/authenticated/private-products/'))return objects.get(path.replace('/authenticated',''));
      if(path.startsWith('/storage/v1/object/private-products/')&&method==='POST'){
        assert.equal(o.headers['x-upsert'],'false');
        if(objects.has(path))throw Object.assign(new Error('conflict'),{status:409});
        objects.set(path,o.body);return;
      }
      if(path==='/rest/v1/assets'&&method==='POST'){if(failAssociation){failAssociation=false;throw new Error('response lost');}assets.push(o.body);return;}
      throw Error('Unexpected '+method+' '+path);
    };
    await assert.rejects(importPackage(dir,pkg,call),/response lost/);
    await importPackage(dir,pkg,call);
    await importPackage(dir,pkg,call);
    assert.equal(products.length,1);assert.equal(assets.length,3);assert.equal(objects.size,3);
    products[0].title='Manually edited';await assert.rejects(importPackage(dir,pkg,call),/edited/);
    await writeFile(join(dir,'cover.png'),'tampered');await assert.rejects(readPackage(dir),/checksum/);
  }finally{await rm(root,{recursive:true,force:true});}
});

test('minimal insert response may be HTTP 201 with an empty body',async()=>{
 const call=api('fake',async()=>new Response(null,{status:201}));
 assert.equal(await call('/rest/v1/products',{method:'POST',body:{}}),null);
});
