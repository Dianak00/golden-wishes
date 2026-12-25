import {readPackage} from './studio-import.mjs';
import {readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const must=(ok,msg)=>{if(!ok)throw Error(msg);};
const slugPattern=/^gw-generated-cloud-\d{4}-\d{2}-\d{2}-[12]-[a-z0-9-]+-motion-v2$/;
export function verifiedCard(pkg,j,p){
  must(j.signature===pkg.signature&&j.slug===pkg.slug&&j.account==='dseller'&&j.status==='created'&&typeof j.id==='string'&&j.id,'Gumroad import journal mismatch');
  must(p?.id===j.id&&p.published===true&&p.name===pkg.m.title,'Listing is not confirmed published: '+pkg.slug);
  const currency=String(p.currency||p.price_currency_type).toUpperCase(), cents=Number(p.price);
  must((currency==='EUR'&&cents===150)||(currency==='USD'&&cents===149),'Unexpected listing price: '+pkg.slug);
  const link=[p.short_url,p.url,p.product_url].find(s=>{
    if(typeof s!=='string')return false;
    try{const u=new URL(s);return u.protocol==='https:'&&u.hostname==='dseller.gumroad.com'&&!u.port&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/l\/[a-zA-Z0-9_-]+\/?$/.test(u.pathname);}catch{return false;}
  })||([p.custom_permalink,p.permalink].includes(pkg.slug)?'https://dseller.gumroad.com/l/'+pkg.slug:null);
  must(link,'Could not confirm public storefront link: '+pkg.slug);
  return {id:pkg.slug,title:pkg.m.title,description:pkg.m.description,category:pkg.m.category,price:cents/100,currency,purchaseUrl:link};
}
export async function exportCatalog(folder,dest,slugs,call){
  must(slugs.length>0&&new Set(slugs).size===slugs.length&&slugs.every(s=>slugPattern.test(s)),'Explicit valid approved product IDs required');
  const checked=[];
  for(const slug of slugs){
    const dir=join(folder,'premium-'+slug.slice('gw-generated-'.length));
    const pkg=await readPackage(dir);
    must(pkg.slug===slug,'Package ID mismatch');
    const j=JSON.parse(await readFile(join(dir,'gumroad-draft.json'),'utf8'));
    must(j.signature===pkg.signature&&j.slug===slug&&j.account==='dseller'&&j.status==='created'&&typeof j.id==='string'&&j.id,'Gumroad journal mismatch');
    const card=verifiedCard(pkg,j,call(['products','view',j.id,'--json','--no-input','--quiet'])?.product);
    checked.push({card,files:pkg.files.filter(f=>f.role==='cover'||f.role==='preview')});
  }
  // Write only the two public preview assets and catalog metadata. Never ZIP or private journals.
  await rm(dest,{recursive:true,force:true});
  await mkdir(dest,{recursive:true});
  for(const {card,files} of checked){
    await mkdir(join(dest,card.id));
    for(const f of files)await writeFile(join(dest,card.id,f.name),f.bytes);
    console.log('Confirmed published:',card.title,card.purchaseUrl);
  }
  await writeFile(join(dest,'catalog.json'),JSON.stringify(checked.map(c=>c.card).sort((a,b)=>b.id.localeCompare(a.id)),null,2));
}
function cli(exe,args){
  const env={...process.env};
  for(const k of Object.keys(env))if(/^GUMROAD_/i.test(k))delete env[k];
  const r=spawnSync(exe,args,{encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024,timeout:120000,env});
  must(!r.error&&r.status===0,'Gumroad read-only verification failed.');
  return JSON.parse(r.stdout);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [exe,folder,...slugs]=process.argv.slice(2);
  exportCatalog(folder,resolve('dist/generated-premium'),slugs,args=>cli(exe,args)).catch(e=>{console.error(e.message);process.exitCode=1;});
}
