import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkPlan,createDraft,draftArgs,gumroadTags,repairThumbnail,repriceExisting } from './gumroad-drafts.mjs';
const pkg={signature:'example',slug:'gw-generated-example',m:{title:'Example',description:'Example description',keywords:['greeting']}};
const prepare=async()=>({path:'/temp/thumbnail.png',cleanup:async()=>{}});
const plan={dry_run:true,uploads:[{kind:'thumbnail'}],request:{method:'POST',path:'/products',body:{draft:true,price:149,price_currency_type:'usd',custom_permalink:pkg.slug}}};
test('only draft create, USD 1.49, local ZIP and preview; reject unsafe dry run',()=>{
 const args=draftArgs('/local',pkg);
 assert.ok(args.includes('--draft'));assert.ok(args.includes('--file'));assert.ok(args.includes('--preview-video'));assert.ok(args.includes('--thumbnail'));assert.ok(!args.includes('publish'));
 checkPlan(plan,pkg.slug);
 assert.throws(()=>checkPlan({...plan,uploads:[]},pkg.slug),/thumbnail/);
 assert.throws(()=>checkPlan({...plan,request:{...plan.request,body:{...plan.request.body,draft:false}}},pkg.slug),/stopped/);
});
test('read-only plan; successful create once; repeated runs never create duplicate',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gw-gumroad-'));
 try {
  let creates=0;
  const call=args=>{if(args.includes('--dry-run'))return plan;if(args[1]==='create'){creates++;return {product:{id:'id',published:false}};}if(args[1]==='view')return {product:{published:false,price:149,currency:'usd'}};throw Error('unexpected');};
  await createDraft(dir,pkg,call,false,'dseller',false,prepare);assert.equal(creates,0);
  await createDraft(dir,pkg,call,true,'dseller',false,prepare);await createDraft(dir,pkg,call,true,'dseller',false,prepare);assert.equal(creates,1);
  assert.equal(JSON.parse(await readFile(join(dir,'gumroad-draft.json'),'utf8')).status,'created');
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('ambiguous response never retries create',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gw-gumroad-'));
 try{
  let creates=0;
  const call=args=>{if(args.includes('--dry-run'))return plan;creates++;throw Error('lost response');};
  await assert.rejects(createDraft(dir,pkg,call,true,'dseller',false,prepare),/lost response/);
  await assert.rejects(createDraft(dir,pkg,call,true,'dseller',false,prepare),/unresolved/);
  assert.equal(creates,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('explicit recovery refuses matching existing listing even if draft creation returned an error',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gw-gumroad-'));
 try{
  let creates=0;
  const call=args=>{
   if(args[1]==='list')return {products:[{name:'Example',id:'existing',published:false}]};
   if(args.includes('--dry-run'))return plan;
   creates++;throw Error('lost response');
  };
  await assert.rejects(createDraft(dir,pkg,call,true,'dseller',false,prepare),/lost response/);
  await assert.rejects(createDraft(dir,pkg,call,true,'dseller',true,prepare),/Matching Gumroad listing/);
  assert.equal(creates,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('explicit recovery with empty complete result can retry once',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gw-gumroad-'));
 try{
  let creates=0;
  const call=args=>{
   if(args[1]==='list')return {products:[]};
   if(args.includes('--dry-run'))return plan;
   if(args[1]==='view')return {product:{published:false,price:149,currency:'usd'}};
   creates++;if(creates===1)throw Error('lost response');
   return {product:{id:'id',published:false}};
  };
  await assert.rejects(createDraft(dir,pkg,call,true,'dseller',false,prepare),/lost response/);
  await createDraft(dir,pkg,call,true,'dseller',true,prepare);assert.equal(creates,2);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('Gumroad tags are unique, useful and strictly shorter than 20 characters',()=>{
 const tags=gumroadTags({category:'Christmas',keywords:['christmas','animated greeting card','luxury digital card','x'.repeat(20),'GIF','MP4']});
 assert.deepEqual(tags,['christmas','animated card','luxury card','gif','mp4']);
 assert.ok(tags.every(t=>t.length<20));
});


test('thumbnail repair plans and sets only the missing thumbnail on exact existing product, never publishes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gw-thumb-test-'));
 try{
  const journal={signature:pkg.signature,slug:pkg.slug,account:'dseller',status:'created',id:'existing'};
  const {writeFile}=await import('node:fs/promises');
  await writeFile(join(dir,'gumroad-draft.json'),JSON.stringify(journal));
  const product={id:'existing',short_url:'https://dseller.gumroad.com/l/'+pkg.slug,published:true,price:150,thumbnail_url:null};
  let writes=0;
  const call=args=>{
    if(args[1]==='view')return {product:{...product}};
    assert.deepEqual(args.slice(0,4),['products','thumbnail','set','existing']);
    if(args.includes('--dry-run'))return {dry_run:true,uploads:[{kind:'thumbnail'}],request:{method:'POST',path:'/direct_uploads'},follow_up_requests:[{method:'POST',path:'/products/existing/thumbnail'}]};
    writes++;product.thumbnail_url='https://public-files.gumroad.com/thumbnail';return {success:true};
  };
  assert.equal(await repairThumbnail(dir,pkg,call,false,'dseller',prepare),'planned');
  assert.equal(writes,0);
  assert.equal(await repairThumbnail(dir,pkg,call,true,'dseller',prepare),'updated');
  assert.equal(await repairThumbnail(dir,pkg,call,true,'dseller',prepare),'skipped');
  assert.equal(writes,1);
  product.short_url='https://dseller.gumroad.com/l/something-else';
  await assert.rejects(repairThumbnail(dir,pkg,call,true,'dseller',prepare),/identity/);
  assert.equal(writes,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('reprice only exact existing generated product; plan is read-only; publication unchanged',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gw-price-test-'));
 try{
  const {writeFile}=await import('node:fs/promises');
  await writeFile(join(dir,'gumroad-draft.json'),JSON.stringify({signature:pkg.signature,slug:pkg.slug,account:'dseller',status:'created',id:'existing'}));
  const p={id:'existing',name:pkg.m.title,published:true,price:150,currency:'eur',short_url:'https://dseller.gumroad.com/l/'+pkg.slug};let writes=0;
  const call=args=>{if(args[1]==='view')return {product:{...p}};
   assert.deepEqual(args.slice(0,3),['products','update','existing']);
   if(args.includes('--dry-run'))return {dry_run:true,request:{method:'PUT',path:'/products/existing',body:{price:'149',price_currency_type:'usd'}}};
   writes++;p.price=149;p.currency='usd';return {product:{...p}};
  };
  assert.equal(await repriceExisting(dir,pkg,call,false,'dseller'),'planned');assert.equal(writes,0);
  assert.equal(await repriceExisting(dir,pkg,call,true,'dseller'),'updated');
  assert.equal(await repriceExisting(dir,pkg,call,true,'dseller'),'skipped');assert.equal(writes,1);assert.equal(p.published,true);
 }finally{await rm(dir,{recursive:true,force:true});}
});
