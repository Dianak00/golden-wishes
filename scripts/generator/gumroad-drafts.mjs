// Only create unpublished digital products using the official Gumroad CLI.
// No publish, update, delete or payment operations are implemented.
import { readPackage } from './studio-import.mjs';
import { readFile, readdir, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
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
export function draftArgs(dir,pkg){
  const {m,slug}=pkg;
  return ['products','create','--draft','--type','digital','--price','1.50','--currency','eur',
    '--name',m.title,'--description',html(m.description),'--custom-permalink',slug,
    '--file',join(dir,'buyer.zip'),'--file-name','Golden Wishes - greeting card.zip',
    '--cover-image',join(dir,'cover.png'),'--preview-video',join(dir,'preview.mp4'),
    ...gumroadTags(m).flatMap(k=>['--tag',k]),'--json','--no-input','--quiet'];
}
export function checkPlan(plan,slug){
  const req=plan?.request,b=req?.body;
  requireThat(plan?.dry_run===true&&req.method==='POST'&&req.path==='/products'&&
    [true,'true'].includes(b?.draft)&&Number(b?.price)===150&&
    String(b?.price_currency_type).toLowerCase()==='eur'&&b?.custom_permalink===slug,
    'CLI dry-run did not confirm a private EUR 1.50 draft; stopped before upload.');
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
export async function createDraft(dir,pkg,call,live,account,recover=false){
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
  const args=draftArgs(dir,pkg);
  checkPlan(call([...args,'--dry-run']),pkg.slug);
  if(!live){console.log('Verified unpublished EUR 1.50 plan:',pkg.slug);return;}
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
  requireThat(Number(verified.price)===150&&String(verified.currency||verified.price_currency_type).toLowerCase()==='eur','Price not confirmed EUR 1.50; inspect draft.');
  await writeFile(state+'.next',JSON.stringify({...pending,status:'created'},null,2),{flag:'wx'});
  await rename(state+'.next',state);
  console.log('Gumroad private draft created: '+mSafe(pkg.m.title)+' | EUR 1.50 | '+p.id);
}
function mSafe(s){return s.replace(/[\u0000-\u001f\u007f]/g,' ');}
async function main(){
  const [exe,folder,store,mode,recovery]=process.argv.slice(2);
  requireThat(exe&&folder&&/^[a-z0-9-]+$/.test(store)&&['--dry-run','--create-drafts'].includes(mode),'Invalid arguments');
  const call=args=>cli(exe,args);
  const u=call(['user','--json','--no-input','--quiet']).user;
  const name=String(u?.username||'').toLowerCase();
  const urls=[u?.url,u?.profile_url,u?.seller_url,u?.storefront_url].filter(x=>typeof x==='string');
  const validUrl=urls.some(x=>{try{return new URL(x).hostname===store+'.gumroad.com';}catch{return false;}});
  requireThat(name===store||validUrl,'Signed-in store did not match '+store+'; no uploads made.');
  const dirs=(await readdir(folder,{withFileTypes:true})).filter(d=>d.isDirectory()&&/^premium-cloud-\d{4}-\d{2}-\d{2}-[12]-[a-z0-9-]+-motion-v2$/.test(d.name)).map(d=>join(folder,d.name)).sort();
  requireThat(dirs.length,'No generated cloud product packages found.');
  for(const dir of dirs)await createDraft(dir,await readPackage(dir),call,mode==='--create-drafts',store,recovery==='--recover-missing');
  console.log('Finished; no publication commands executed.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});
