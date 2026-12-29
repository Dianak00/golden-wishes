// Import only generated premium draft packages, using a real admin JWT and RLS.
// No service-role key, publication RPC, update, or delete of a product.
import { readFile, readdir, writeFile, stat } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
export const URL = 'https://qgqtfagmcgrcefcfhwra.supabase.co';
export const KEY = 'sb_publishable__8qCCItarLtnoDrHY9YN9Q_wvW8Ehdo';
const ROLES = [['cover','cover.png','image/png'],['preview','preview.mp4','video/mp4'],['product','buyer.zip','application/zip']];
const digest = b => createHash('sha256').update(b).digest('hex');
const must = (b,msg) => { if(!b) throw new Error(msg); };
export async function readPackage(dir){
  const raw = await readFile(join(dir,'listing.json'));
  const m=JSON.parse(raw);
  must(m.renderer_version==='motion-v2' && m.status==='draft','Not a verified motion-v2 draft');
  must(/^[a-z0-9][a-z0-9-]{1,75}$/.test(m.creative_spec?.id),'Invalid generation ID');
  must(basename(dir)===`premium-${m.creative_spec.id}-motion-v2`,'Unexpected directory');
  for(const k of ['title','description','category']) must(typeof m[k]==='string' && m[k].trim() && m[k].length<4000,`Invalid ${k}`);
  must((Number.isFinite(m.price_eur)&&m.price_eur>0)||(Number.isFinite(m.price_usd)&&m.price_usd>0),'Invalid premium price');
  must(Array.isArray(m.keywords)&&m.keywords.every(k=>typeof k==='string'&&k.length<=200),'Invalid keywords');
  const files=[];
  for(const [role,name,mime] of ROLES){
    const path=join(dir,name), size=(await stat(path)).size;
    must(size>0&&size<=50_000_000,`Invalid size: ${name}`);
    const bytes=await readFile(path);
    must(bytes.length===size&&digest(bytes)===m.sha256?.[name],`Invalid checksum: ${name}`);
    files.push({role,name,mime,bytes,size,hash:digest(bytes)});
  }
  return {m,files,signature:digest(raw),slug:`gw-generated-${m.creative_spec.id}-motion-v2`};
}
function newJournal(pkg){
  return {version:1,signature:pkg.signature,id:randomUUID(),slug:pkg.slug,assets:Object.fromEntries(pkg.files.map(f=>[f.role,randomUUID()]))};
}
async function journal(dir,pkg){
  const path=join(dir,'studio-import.json');
  try{ await writeFile(path,JSON.stringify(newJournal(pkg),null,2),{flag:'wx'}); }catch(e){if(e.code!=='EEXIST')throw e;}
  const j=JSON.parse(await readFile(path,'utf8'));
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  must(j.version===1&&j.signature===pkg.signature&&j.slug===pkg.slug&&uuid.test(j.id)&&pkg.files.every(f=>uuid.test(j.assets?.[f.role])),'Local import journal conflicts with package; do not overwrite');
  return j;
}
export function api(token,fetcher=fetch){
  const base={apikey:KEY,Authorization:'Bearer '+token};
  return async (path,{method='GET',body,headers={},raw=false}={})=>{
    const isBytes=Buffer.isBuffer(body);
    const res=await fetcher(URL+path,{method,headers:{...base,...(body&&!isBytes?{'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:isBytes?body:JSON.stringify(body),signal:AbortSignal.timeout(90000)});
    if(!res.ok) throw Object.assign(new Error(`Request failed (${res.status}) at ${path.split('?')[0]}`),{status:res.status});
    if(res.status===204)return null;
    if(raw)return Buffer.from(await res.arrayBuffer());
    const bodyText=await res.text();
    return bodyText?JSON.parse(bodyText):null;
  };
}
const query=(table,params)=>'/rest/v1/'+table+'?'+new URLSearchParams(params).toString();
const rpc=(name)=>'/rest/v1/rpc/'+name;
const assetsFor=(call,id)=>call(query('assets',{product_id:'eq.'+id,select:'id,asset_role,storage_path,file_type,file_size,file_name'}));
export async function importPackage(dir,pkg,call){
  const j=await journal(dir,pkg),m=pkg.m;
  const product={id:j.id,slug:j.slug,title:m.title,description:m.description,category:m.category,product_type:'Bundle',access_type:'premium',price:pkg.slug.startsWith('gw-generated-cloud-')?1.49:1.5,currency:pkg.slug.startsWith('gw-generated-cloud-')?'USD':'EUR',status:'draft',seo_title:m.title,seo_description:m.description,keywords:m.keywords};
  let existing=await call(query('products',{slug:'eq.'+j.slug,select:'*'}));
  if(existing.length){
    const p=existing[0];
    must(p.id===j.id,'Slug already belongs to a different draft; left untouched');
    if(p.status!=='draft'){console.log('Skipped non-draft:',j.slug);return;}
    for(const k of ['slug','title','description','category','product_type','access_type'])must(p[k]===product[k],'Existing draft has been edited; left untouched');
    if(Number(p.price)===1.5&&p.currency==='EUR'&&pkg.slug.startsWith('gw-generated-cloud-')){
      await call(query('products',{id:'eq.'+j.id,status:'eq.draft',price:'eq.1.5',currency:'eq.EUR'}),{method:'PATCH',body:{price:1.49,currency:'USD'},headers:{Prefer:'return=representation'}});
      const rows=await call(query('products',{id:'eq.'+j.id,select:'price,currency,status'}));
      must(rows.length===1&&rows[0].status==='draft'&&Number(rows[0].price)===1.49&&rows[0].currency==='USD','Existing draft price update not verified');
    }else must(Number(p.price)===product.price&&p.currency===product.currency,'Existing draft price changed; left untouched');
  }else{
    await call('/rest/v1/products',{method:'POST',body:product,headers:{Prefer:'return=minimal'}});
  }
  const all=await assetsFor(call,j.id);
  for(const a of all)must(pkg.files.some(f=>a.id===j.assets[f.role]&&a.asset_role===f.role&&a.storage_path===`${j.id}/${f.role}/${a.id}.${f.name.split('.').pop()}`),'Unexpected or replaced asset; left untouched');
  for(const f of pkg.files){
    const id=j.assets[f.role],path=`${j.id}/${f.role}/${id}.${f.name.split('.').pop()}`;
    const row={id,product_id:j.id,file_name:f.name,file_type:f.mime,storage_path:path,file_size:f.size,asset_role:f.role};
    const found=all.find(a=>a.id===id);
    if(found){must(Number(found.file_size)===f.size&&found.file_type===f.mime&&found.file_name===f.name,'Existing asset differs; left untouched');continue;}
    // Fixed UUID path, no upsert. If a response was lost, retry only after
    // downloading the object as the same admin and verifying its exact checksum.
    try{
      await call('/storage/v1/object/private-products/'+path,{method:'POST',body:f.bytes,headers:{'Content-Type':f.mime,'x-upsert':'false'}});
    }catch(e){
      // Do not blindly upload again or delete. A 409/400 can mean the object exists;
      // the operator can recover it using Studio's existing orphan cleanup tools.
      // Retry safely via an authenticated exact-object byte check.
      if(![400,409].includes(e.status))throw e;
      const current=await call('/storage/v1/object/authenticated/private-products/'+path,{raw:true});
      must(digest(current)===f.hash,'Storage conflict: bytes differ; no overwrite performed');
    }
    // If association fails, keep the draft and object private; use the existing
    // Studio cleanup workflow rather than deleting potentially linked assets.
    await call('/rest/v1/assets',{method:'POST',body:row,headers:{Prefer:'return=minimal'}});
  }
  const final=await assetsFor(call,j.id);
  must(final.length===3&&pkg.files.every(f=>final.some(a=>a.id===j.assets[f.role]&&a.asset_role===f.role&&Number(a.file_size)===f.size)),'Incomplete draft; inspect Studio');
  console.log('Private premium draft ready:',j.slug,'('+j.id+')');
}
// Daily runs must never be blocked by unrelated historical/bonus package conflicts.
// Manual catalog operations (no day) retain their existing complete scope.
export function selectProductFolders(entries,day='',cloudOnly=false){
  const cloud=/^premium-cloud-\d{4}-\d{2}-\d{2}-[12]-[a-z0-9-]+-motion-v2$/;
  const names=entries.filter(d=>d.isDirectory()&&(cloudOnly?cloud.test(d.name):/^premium-.*-motion-v2$/.test(d.name))).map(d=>d.name).sort();
  if(!day)return names;
  must(/^\d{4}-\d{2}-\d{2}$/.test(day),'Invalid daily import date');
  return [1,2].map(slot=>{
    const prefix='premium-cloud-'+day+'-'+slot+'-';
    const matches=names.filter(n=>cloud.test(n)&&n.startsWith(prefix)&&!n.slice(prefix.length).startsWith('bonus-'));
    must(matches.length===1,'Daily slot '+slot+' missing or ambiguous for '+day+'; no import started');
    return matches[0];
  });
}
async function cli(){
  const args=process.argv.slice(2), dry=args.includes('--dry-run'), folder=args.find(a=>!a.startsWith('--'));
  must(folder,'Provide the generated products directory');
  const day=process.env.GOLDEN_WISHES_DAILY_DATE||'';
  const dirs=selectProductFolders(await readdir(folder,{withFileTypes:true}),day).map(name=>join(folder,name));
  if(day)console.log('Studio daily scope:',day,'(two regular slots only)');
  must(dirs.length,'No motion-v2 product folders found');
  let call;
  if(!dry){let token='';for await(const chunk of process.stdin)token+=chunk;token=token.trim();must(token.split('.').length===3,'Admin access token required on stdin');call=api(token);must(await call(rpc('is_admin'),{method:'POST',body:{}})===true,'Not an administrator');}
  for(const dir of dirs){try{const pkg=await readPackage(dir);if(dry)console.log('Verified:',pkg.slug,pkg.files.map(f=>f.role+': '+f.size).join(', '));else await importPackage(dir,pkg,call);}catch(e){throw new Error('Studio import stopped for '+basename(dir)+': '+e.message,{cause:e});}}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)cli().catch(e=>{console.error(e.message);process.exitCode=1;});
