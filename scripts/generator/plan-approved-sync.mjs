// Read only: discover generated products already published by the seller.
import {readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const BASE='https://dianak00.github.io/golden-wishes/generated-premium/catalog.json';
const ID=/^gw-generated-cloud-\d{4}-\d{2}-\d{2}-[12]-[a-z0-9-]+-motion-v2$/;
const must=(ok,msg)=>{if(!ok)throw Error(msg);};
export function plan(catalog,journals,list){
  must(Array.isArray(catalog)&&catalog.length>0&&catalog.every(p=>ID.test(p?.id))&&new Set(catalog.map(p=>p.id)).size===catalog.length,'Live catalog missing or invalid; will not overwrite.');
  must(Array.isArray(list?.products)&&!list.next_page_key&&new Set(list.products.map(p=>p.id)).size===list.products.length,'Incomplete or ambiguous Gumroad catalog.');
  const journalBySlug=new Map(journals.map(j=>[j.slug,j]));
  must(journalBySlug.size===journals.length&&new Set(journals.map(j=>j.id)).size===journals.length,'Duplicate local product journal.');
  const remote=new Map(list.products.map(p=>[p.id,p]));
  // Previously listed items must remain in the candidate. Never silently drop
  // products because of a missing file, API outage, or changed Gumroad listing.
  for(const card of catalog){
    const j=journalBySlug.get(card.id);
    must(j&&remote.get(j.id)?.published===true,'Existing public product missing or withdrawn; inspect before another deploy: '+card.id);
  }
  const current=catalog.map(p=>p.id).sort();
  const candidates=journals.filter(j=>remote.get(j.id)?.published===true).map(j=>j.slug).sort();
  const added=candidates.filter(id=>!current.includes(id));
  return {current,candidates,added};
}
function cli(exe,args){
  const env={...process.env};
  for(const key of Object.keys(env))if(/^GUMROAD_/i.test(key))delete env[key];
  const r=spawnSync(exe,args,{encoding:'utf8',windowsHide:true,maxBuffer:32*1024*1024,timeout:180000,env});
  must(!r.error&&r.status===0,'Gumroad read-only request failed; no deploy.');
  return JSON.parse(r.stdout);
}
async function main(){
  const [exe,folder]=process.argv.slice(2);
  must(exe&&folder,'Missing CLI path or generated folder.');
  const response=await fetch(BASE+'?sync='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(30000)});
  must(response.ok,'Live catalog is unavailable; no deploy.');
  const catalog=await response.json();
  const journals=[];
  for(const d of await readdir(folder,{withFileTypes:true})){
    if(!d.isDirectory()||!/^premium-cloud-\d{4}-\d{2}-\d{2}-[12]-[a-z0-9-]+-motion-v2$/.test(d.name))continue;
    let j;
    try{j=JSON.parse(await readFile(join(folder,d.name,'gumroad-draft.json'),'utf8'));}catch(e){if(e.code==='ENOENT')continue;throw e;}
    if(j.status!=='created')continue;
    must(j.account==='dseller'&&ID.test(j.slug)&&'premium-'+j.slug.slice('gw-generated-'.length)===d.name&&typeof j.id==='string'&&j.id&&/^[a-f0-9]{64}$/.test(j.signature),'Invalid Gumroad journal; no deploy.');
    journals.push(j);
  }
  const u=cli(exe,['user','--json','--no-input','--quiet']).user;
  const valid=String(u?.username||'').toLowerCase()==='dseller'||[u?.url,u?.profile_url,u?.seller_url,u?.storefront_url].some(x=>{try{return new URL(x).hostname==='dseller.gumroad.com';}catch{return false;}});
  must(valid,'Gumroad account does not match DSeller.');
  const list=cli(exe,['products','list','--all','--page-delay','200ms','--json','--no-input']);
  console.log(JSON.stringify(plan(catalog,journals,list)));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});
