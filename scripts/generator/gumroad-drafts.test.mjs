import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkPlan,createDraft,draftArgs,gumroadTags } from './gumroad-drafts.mjs';
const pkg={signature:'example',slug:'gw-generated-example',m:{title:'Example',description:'Example description',keywords:['greeting']}};
const plan={dry_run:true,request:{method:'POST',path:'/products',body:{draft:true,price:150,price_currency_type:'eur',custom_permalink:pkg.slug}}};
test('only draft create, EUR 1.50, local ZIP and preview; reject unsafe dry run',()=>{
 const args=draftArgs('/local',pkg);
 assert.ok(args.includes('--draft'));assert.ok(args.includes('--file'));assert.ok(args.includes('--preview-video'));assert.ok(!args.includes('publish'));
 checkPlan(plan,pkg.slug);
 assert.throws(()=>checkPlan({...plan,request:{...plan.request,body:{...plan.request.body,draft:false}}},pkg.slug),/stopped/);
});
test('read-only plan; successful create once; repeated runs never create duplicate',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gw-gumroad-'));
 try {
  let creates=0;
  const call=args=>{if(args.includes('--dry-run'))return plan;if(args[1]==='create'){creates++;return {product:{id:'id',published:false}};}if(args[1]==='view')return {product:{published:false,price:150,currency:'eur'}};throw Error('unexpected');};
  await createDraft(dir,pkg,call,false,'dseller');assert.equal(creates,0);
  await createDraft(dir,pkg,call,true,'dseller');await createDraft(dir,pkg,call,true,'dseller');assert.equal(creates,1);
  assert.equal(JSON.parse(await readFile(join(dir,'gumroad-draft.json'),'utf8')).status,'created');
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('ambiguous response never retries create',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gw-gumroad-'));
 try{
  let creates=0;
  const call=args=>{if(args.includes('--dry-run'))return plan;creates++;throw Error('lost response');};
  await assert.rejects(createDraft(dir,pkg,call,true,'dseller'),/lost response/);
  await assert.rejects(createDraft(dir,pkg,call,true,'dseller'),/unresolved/);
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
  await assert.rejects(createDraft(dir,pkg,call,true,'dseller'),/lost response/);
  await assert.rejects(createDraft(dir,pkg,call,true,'dseller',true),/Matching Gumroad listing/);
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
   if(args[1]==='view')return {product:{published:false,price:150,currency:'eur'}};
   creates++;if(creates===1)throw Error('lost response');
   return {product:{id:'id',published:false}};
  };
  await assert.rejects(createDraft(dir,pkg,call,true,'dseller'),/lost response/);
  await createDraft(dir,pkg,call,true,'dseller',true);assert.equal(creates,2);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('Gumroad tags are unique, useful and strictly shorter than 20 characters',()=>{
 const tags=gumroadTags({category:'Christmas',keywords:['christmas','animated greeting card','luxury digital card','x'.repeat(20),'GIF','MP4']});
 assert.deepEqual(tags,['christmas','animated card','luxury card','gif','mp4']);
 assert.ok(tags.every(t=>t.length<20));
});
