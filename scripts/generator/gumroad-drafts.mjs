// Only create unpublished digital products using the official Gumroad CLI.
// Only thumbnail-specific media writes are allowed for already-created products.
// No publish, generic update, delete or payment operations are implemented.
import { readPackage, selectProductFolders } from './studio-import.mjs';
import { readFile, readdir, writeFile, rename, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const requireThat=(ok,msg)=>{if(!ok)throw Error(msg);};
const html=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function gumroadTags(m){
  const aliases={'animated greeting card':'animated card','luxury digital card':'luxury card','digital greeting card':'digital greeting'};
  const values=[m.category,...m.keywords,'animated card','digital greeting','luxury card']
    .filter(v=>typeof v==='string')
    .map(v=>v.trim().toLowerCase())
    .map(v=>aliases[v]||v)
    .filter(v=>v.length>0&&v.length<20);
  return [...new Set(values)].slice(0,5);
}
export function draftArgs(dir,pkg,thumbnail=join(dir,'gumroad-thumbnail.png')){
  const {m,slug}=pkg;
  return ['products','create','--draft','--type','digital','--price','1.49','--currency','usd',
    '--name',m.title,'--description',html(m.description),'--custom-permalink',slug,
    '--file',join(dir,'buyer.zip'),'--file-name','Golden Wishes - greeting card.zip',
    '--cover-image',join(dir,'cover.png'),'--preview-video',join(dir,'preview.mp4'),'--thumbnail',thumbnail,
    ...gumroadTags(m).flatMap(k=>['--tag',k]),'--json','--no-input','--quiet'];
}
export function checkPlan(plan,slug){
  const req=plan?.request,b=req?.body;
  requireThat(plan?.dry_run===true&&req.method==='POST'&&req.path==='/products'&&
    [true,'true'].includes(b?.draft)&&Number(b?.price)===149&&
    String(b?.price_currency_type).toLowerCase()==='usd'&&b?.custom_permalink===slug,
    'CLI dry-run did not confirm a private USD 1.49 draft; stopped before upload.');
  requireThat(plan.uploads?.some(u=>u.kind==='thumbnail'),'CLI dry-run did not include the catalog thumbnail; stopped before upload.');
}
// Prepare a 720x720 thumbnail from the verified, already watermarked public cover.
// No crop of the greeting itself, no buyer file, no AI calls and no extra fees.
export const THUMB_FILTER='[0:v]split=2[bg][fg];[bg]scale=720:720:force_original_aspect_ratio=increase,crop=720:720,gblur=sigma=25,eq=brightness=-0.16[back];[fg]scale=720:720:force_original_aspect_ratio=decrease[front];[back][front]overlay=(W-w)/2:(H-h)/2';
export async function makeThumbnail(dir){
  const work=await mkdtemp(join(tmpdir(),'gw-thumb-'));
  const path=join(work,'thumbnail.png');
  try{
    const r=spawnSync('docker',['run','--rm','--network','none','--entrypoint','ffmpeg',
      '--mount','type=bind,source='+resolve(dir)+',target=/source,readonly',
      '--mount','type=bind,source='+resolve(work)+',target=/output',
      'golden-wishes-generator:v1','-v','error','-y','-threads','2','-i','/source/cover.png',
      '-filter_complex_threads','1','-filter_complex',THUMB_FILTER,'-frames:v','1','-threads','1','/output/thumbnail.png'],
      {encoding:'utf8',windowsHide:true,timeout:120000});
    requireThat(!r.error&&r.status===0,'Thumbnail render failed; check Docker Desktop.');
    const b=await readFile(path);
    requireThat(b.length>1000&&b.length<50_000_000&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&b.readUInt32BE(16)===720&&b.readUInt32BE(20)===720,'Invalid thumbnail image.');
    return {path,cleanup:()=>rm(work,{recursive:true,force:true})};
  }catch(e){await rm(work,{recursive:true,force:true});throw e;}
}
function verifyExisting(p,j,pkg,store){
  const match=[p?.short_url,p?.url,p?.product_url].some(v=>{
    try{const u=new URL(v);return u.protocol==='https:'&&u.hostname===store+'.gumroad.com'&&u.pathname.replace(/\/$/,'')==='/l/'+pkg.slug;}catch{return false;}
  });
  requireThat(p?.id===j.id&&(match||p.custom_permalink===pkg.slug)&&typeof p.published==='boolean',
    'Existing Gumroad product identity/status could not be confirmed; left untouched.');
  requireThat(Object.hasOwn(p,'thumbnail_url')&&(p.thumbnail_url===null||typeof p.thumbnail_url==='string'),
    'Gumroad did not report thumbnail status; left untouched.');
}
export async function repairThumbnail(dir,pkg,call,live,store,prepare=makeThumbnail){
  let j;
  try{j=JSON.parse(await readFile(join(dir,'gumroad-draft.json'),'utf8'));}catch(e){
    if(e.code==='ENOENT'){console.log('Skipped: no Gumroad journal:',pkg.slug);return 'skipped';}throw e;
  }
  if(j.status!=='created'){console.log('Skipped: unresolved journal:',pkg.slug);return 'skipped';}
  requireThat(j.signature===pkg.signature&&j.slug===pkg.slug&&j.account===store&&typeof j.id==='string'&&/^[A-Za-z0-9_+=-]+$/.test(j.id),'Gumroad journal mismatch; no changes.');
  const view=()=>call(['products','view',j.id,'--json','--no-input','--quiet'])?.product;
  const before=view();verifyExisting(before,j,pkg,store);
  if(before.thumbnail_url){console.log('Thumbnail already exists:',pkg.slug);return 'skipped';}
  const thumb=await prepare(dir);
  try{
    const args=['products','thumbnail','set',j.id,'--image',thumb.path,'--json','--no-input','--quiet'];
    const plan=call([...args,'--dry-run']);
    const follow=plan?.follow_up_requests;
    requireThat(plan?.dry_run===true&&plan.uploads?.length===1&&plan.uploads[0].kind==='thumbnail'&&
      plan.request?.method==='POST'&&plan.request.path==='/direct_uploads'&&
      follow?.length===1&&follow[0].method==='POST'&&
      decodeURIComponent(follow[0].path)==='/products/'+j.id+'/thumbnail',
      'CLI dry run did not confirm only the exact product thumbnail.');
    if(!live){console.log('Missing thumbnail (plan only):',pkg.slug);return 'planned';}
    // Recheck immediately before the one authorized media mutation.
    const current=view();verifyExisting(current,j,pkg,store);
    if(current.thumbnail_url){console.log('Thumbnail now exists:',pkg.slug);return 'skipped';}
    call(args);
    const after=view();verifyExisting(after,j,pkg,store);
    requireThat(after.thumbnail_url&&after.published===current.published&&String(after.price)===String(current.price),
      'Thumbnail or unchanged publication/price not yet confirmed; inspect Gumroad before retrying.');
    console.log('Thumbnail verified:',pkg.slug);return 'updated';
  }finally{await thumb.cleanup();}
}
export async function repriceExisting(dir,pkg,call,live,store){
  let j;
  try{j=JSON.parse(await readFile(join(dir,'gumroad-draft.json'),'utf8'));}catch(e){if(e.code==='ENOENT')return 'skipped';throw e;}
  if(j.status!=='created')throw Error('Unresolved Gumroad journal: '+pkg.slug);
  requireThat(j.signature===pkg.signature&&j.slug===pkg.slug&&j.account===store&&typeof j.id==='string'&&/^[A-Za-z0-9_+=-]+$/.test(j.id),'Gumroad journal mismatch');
  const view=()=>call(['products','view',j.id,'--json','--no-input','--quiet'])?.product;
  const identity=p=>{
    const urlMatches=[p?.short_url,p?.url,p?.product_url].some(v=>{
      try{const u=new URL(v);return u.protocol==='https:'&&u.hostname===store+'.gumroad.com'&&(u.pathname==='/l/'+pkg.slug||u.pathname==='/l/'+pkg.slug+'/');}catch{return false;}
    });
    requireThat(p?.id===j.id&&p.name===pkg.m.title&&(urlMatches||p.custom_permalink===pkg.slug)&&typeof p.published==='boolean','Product identity/status not verified: '+pkg.slug);
  };
  const price=p=>[Number(p.price),String(p.currency||p.price_currency_type).toUpperCase()];
  const before=view();identity(before);
  const [cents,currency]=price(before);
  if(cents===149&&currency==='USD'){console.log('Already USD 1.49:',pkg.slug);return 'skipped';}
  requireThat(cents===150&&currency==='EUR','Unexpected price; not replaced: '+pkg.slug);
  const args=['products','update',j.id,'--price','1.49','--currency','usd','--json','--no-input','--quiet'];
  const plan=call([...args,'--dry-run']), req=plan?.request,body=req?.body;
  requireThat(plan?.dry_run===true&&req?.method==='PUT'&&decodeURIComponent(req.path)==='/products/'+j.id&&Number(body?.price)===149&&String(body?.price_currency_type).toLowerCase()==='usd'&&Object.keys(body).every(k=>['price','price_currency_type'].includes(k))&&!plan.follow_up_requests?.length&&!plan.uploads?.length,'CLI dry run did not confirm price-only update.');
  if(!live){console.log('EUR 1.50 -> USD 1.49:',pkg.m.title);return 'planned';}
  const current=view();identity(current);const [now,cc]=price(current);
  if(now===149&&cc==='USD')return 'skipped';
  requireThat(now===150&&cc==='EUR'&&current.published===before.published,'Listing changed since preview; stopped.');
  call(args);
  const after=view();identity(after);const [final,fc]=price(after);
  requireThat(final===149&&fc==='USD'&&after.published===current.published,'Price/status not verified; inspect Gumroad.');
  console.log('Verified USD 1.49:',pkg.m.title);return 'updated';
}
function cli(exe,args){
  const env={...process.env};
  // No alternate API bases or inherited seller token; use the signed-in CLI account.
  for(const k of Object.keys(env))if(/^GUMROAD_/i.test(k))delete env[k];
  const r=spawnSync(exe,args,{encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024,timeout:10*60*1000,env});
  if(r.error||r.status!==0){
    // Some CLI versions put errors on stdout. Never print complete response,
    // upload URLs, auth values or file-transfer credentials.
    const raw=String(r.stderr||r.stdout||r.error?.message||'No error information');
    const detail=raw.replace(/https?:\/\/[^\s"<>]+/gi,'[URL hidden]')
      .replace(/(?:bearer|access[_ -]?token|authorization|secret|password|signature)[\s:=]+"?[^\s",}]+/gi,'[credential hidden]')
      .replace(/\x1b\[[0-9;]*m/g,'').slice(0,1000);
    throw Error('Gumroad '+args.slice(0,2).join(' ')+' failed (exit '+r.status+'): '+detail+'\nCheck Gumroad drafts before retrying.');
  }
  try{return JSON.parse(r.stdout);}catch{throw Error('Unexpected Gumroad CLI response; stopped.');}
}
export function matchingProducts(products,pkg){
  requireThat(Array.isArray(products),'Could not verify entire Gumroad catalog.');
  return products.filter(p=>p.name===pkg.m.title||[p.custom_permalink,p.permalink,p.short_url,p.url,p.product_url].some(v=>{
    if(typeof v!=='string')return false;
    try{return new URL(v).pathname.replace(/\/$/,'').split('/').pop()===pkg.slug;}catch{return v===pkg.slug;}
  }));
}
export async function createDraft(dir,pkg,call,live,account,recover=false,prepare=makeThumbnail){
  const state=join(dir,'gumroad-draft.json');
  let previous;
  try{previous=JSON.parse(await readFile(state,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  if(previous){
    requireThat(previous.signature===pkg.signature&&previous.slug===pkg.slug&&previous.account===account,'Draft journal conflict; no changes');
    if(previous.status==='created'){console.log('Already created:',pkg.slug);return;}
    requireThat(recover&&live&&previous.status==='attempted'&&!previous.id,'Previous attempt unresolved; check Gumroad dashboard, do not retry blindly.');
    const catalog=call(['products','list','--all','--page-delay','200ms','--json','--no-input']);
    requireThat(!catalog.next_page_key,'Catalog pagination incomplete; no retry.');
    const matches=matchingProducts(catalog.products,pkg);
    if(matches.length){
      for(const p of matches)console.log('Possible existing product:',mSafe(p.name||''),'ID:',p.id,'Published:',p.published);
      throw Error('Matching Gumroad listing found; no duplicate created. Inspect the existing draft.');
    }
    // Explicit recovery only: preserve old attempt, never remove its evidence.
    await rename(state,join(dir,'gumroad-attempt-'+randomUUID()+'.json'));
    console.log('No matching listing in the complete catalog; retry explicitly authorized.');

  }
  const thumb=await prepare(dir);
  try{
  const args=draftArgs(dir,pkg,thumb.path);
  checkPlan(call([...args,'--dry-run']),pkg.slug);
  if(!live){console.log('Verified unpublished USD 1.49 plan:',pkg.slug);return;}
  const journal={signature:pkg.signature,slug:pkg.slug,account,status:'attempted'};
  await writeFile(state,JSON.stringify(journal,null,2),{flag:'wx'});
  const result=call(args),p=result?.product;
  requireThat(typeof p?.id==='string'&&p.id.length>0,'Missing Gumroad product ID; inspect dashboard.');
  // Persist ID even if verification fails; never re-create automatically.
  const pending={...journal,id:p.id,status:'needs-verification'};
  await writeFile(state+'.next',JSON.stringify(pending,null,2),{flag:'wx'});
  await rename(state+'.next',state);
  const verified=call(['products','view',p.id,'--json','--no-input','--quiet'])?.product;
  requireThat(p.published===false&&verified?.published===false,'Product status was not confirmed private; inspect Gumroad immediately.');
  requireThat(Number(verified.price)===149&&String(verified.currency||verified.price_currency_type).toLowerCase()==='usd','Price not confirmed USD 1.49; inspect draft.');
  await writeFile(state+'.next',JSON.stringify({...pending,status:'created'},null,2),{flag:'wx'});
  await rename(state+'.next',state);
  console.log('Gumroad private draft created: '+mSafe(pkg.m.title)+' | USD 1.49 | '+p.id);
  if(!verified.thumbnail_url)console.warn('Thumbnail not yet visible in product response; check with -ThumbnailPlan.');
  }finally{await thumb.cleanup();}
}
function mSafe(s){return s.replace(/[\u0000-\u001f\u007f]/g,' ');}
async function main(){
  const [exe,folder,store,mode,recovery]=process.argv.slice(2);
  requireThat(exe&&folder&&/^[a-z0-9-]+$/.test(store)&&['--dry-run','--create-drafts','--thumbnail-plan','--apply-thumbnails','--reprice-plan','--apply-prices'].includes(mode),'Invalid arguments');
  const call=args=>cli(exe,args);
  const u=call(['user','--json','--no-input','--quiet']).user;
  const name=String(u?.username||'').toLowerCase();
  const urls=[u?.url,u?.profile_url,u?.seller_url,u?.storefront_url].filter(x=>typeof x==='string');
  const validUrl=urls.some(x=>{try{return new URL(x).hostname===store+'.gumroad.com';}catch{return false;}});
  requireThat(name===store||validUrl,'Signed-in store did not match '+store+'; no uploads made.');
  const day=['--dry-run','--create-drafts'].includes(mode)?(process.env.GOLDEN_WISHES_DAILY_DATE||''):'';
  const dirs=selectProductFolders(await readdir(folder,{withFileTypes:true}),day,true).map(name=>join(folder,name));
  if(day)console.log('Gumroad daily scope:',day,'(two regular slots only)');
  requireThat(dirs.length,'No generated cloud product packages found.');
  if(mode==='--reprice-plan'||mode==='--apply-prices'){
    const counts={planned:0,updated:0,skipped:0};
    let failed=0;
    for(const dir of dirs){
      try{const status=await repriceExisting(dir,await readPackage(dir),call,mode==='--apply-prices',store);counts[status]++;}
      catch(e){failed++;console.error('Price check failed: '+e.message);}
    }
    console.log('Price summary:',JSON.stringify({...counts,failed}));
    if(failed)process.exitCode=1;
    return;
  }
  if(mode==='--thumbnail-plan'||mode==='--apply-thumbnails'){
    let failed=0;const counts={planned:0,updated:0,skipped:0};
    for(const dir of dirs){
      try{const status=await repairThumbnail(dir,await readPackage(dir),call,mode==='--apply-thumbnails',store);counts[status]++;}
      catch(e){failed++;console.error('Thumbnail check stopped for '+dir.split(/[\\/]/).pop()+': '+e.message);}
    }
    console.log('Thumbnail summary:',JSON.stringify({...counts,failed}));
    if(failed)process.exitCode=1;
    return;
  }
  for(const dir of dirs)await createDraft(dir,await readPackage(dir),call,mode==='--create-drafts',store,recovery==='--recover-missing');
  console.log('Finished; no publication commands executed.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});

