// Read-only Gumroad catalog. No upstream write methods or database mutations.
const ORIGIN = 'https://dianak00.github.io';
const cors = {'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control':'no-store', 'Vary':'Origin'};
const reply = (status, value) => new Response(JSON.stringify(value), {status, headers:{...cors,'Content-Type':'application/json'}});
const clean = (x, max) => typeof x === 'string' ? x.slice(0,max) : '';
function safeUrl(raw) {
 try {
  const u = new URL(raw);
  if(u.protocol==='https:' && !u.username && !u.password && !u.port &&
    (u.hostname==='gumroad.com'||u.hostname.endsWith('.gumroad.com'))) {
     u.search=''; u.hash=''; return u.href;
  }
 } catch {}
 return null;
}
// Only public Gumroad media, never signed/private downloads or arbitrary hosts.
export function publicImage(raw) {
 if(typeof raw!=='string'||raw.length>1000)return null;
 try{
  const u=new URL(raw);
  if(u.protocol==='https:'&&u.hostname==='public-files.gumroad.com'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&/^\/[A-Za-z0-9_./-]+$/.test(u.pathname)&&!u.pathname.includes('..'))return u.href;
 }catch{}
 return null;
}
const plainText=x=>typeof x==='string'?x.slice(0,16000).replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/\s+/g,' ').trim().slice(0,1500):'';
function listingMetadata(p){
 const candidates=[p.thumbnail_url,p.preview_url,p.cover_image_url,...(Array.isArray(p.covers)?p.covers.slice(0,10).filter(c=>c?.type==='image'||c?.filetype==='png'||c?.filetype==='jpg').map(c=>c.url):[])];
 const image=candidates.map(publicImage).find(Boolean);
 const description=plainText(p.description);
 const tags=Array.isArray(p.tags)?p.tags.filter(t=>typeof t==='string').slice(0,10).map(t=>t.slice(0,60)):[];
 return {...(image?{image_url:image}:{}),...(description?{description}:{}),...(tags.length?{tags}:{})};
}
export function normalizeCatalog(data) {
 if(data?.success!==true || !Array.isArray(data.products)) throw new Error('invalid_response');
 return {products:data.products.slice(0,200).filter(p=>p && typeof p.id==='string' && p.id).map(p=>({
  id:clean(p.id,200),name:clean(p.name,300),price:clean(p.formatted_price,100),
  published:typeof p.published==='boolean'?p.published:null,
  url:safeUrl(p.short_url),...listingMetadata(p)
 })),truncated:data.products.length>200 || Boolean(data.next_page_url || data.next_page_key)};
}
// Keep the API endpoint fixed; never follow a returned URL with credentials.
export async function loadCatalog(call, token) {
 const endpoint='https://api.gumroad.com/v2/products';
 const products=new Map(), seen=new Set();
 let cursor=null;
 for(let page=0;page<20;page++){
  const url=new URL(endpoint);
  if(cursor)url.searchParams.set('page_key',cursor);
  const response=await call(url.href,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'}});
  if(!response.ok)throw new Error('catalog_unavailable');
  const raw=await response.json(), normalized=normalizeCatalog(raw);
  for(const p of normalized.products)if(!products.has(p.id)&&products.size<200)products.set(p.id,p);
  if(products.size>=200 || raw.products.length>200)return {products:[...products.values()],truncated:normalized.truncated || raw.products.length>200 || products.size===200};
  if(!normalized.truncated)return {products:[...products.values()],truncated:false};
  let next=raw.next_page_key;
  if(!next && typeof raw.next_page_url==='string'){
   const u=new URL(raw.next_page_url,endpoint);
   if(u.origin===new URL(endpoint).origin && u.pathname==='/v2/products')next=u.searchParams.get('page_key');
  }
  if(typeof next!=='string'||!next||next.length>4096||seen.has(next))return {products:[...products.values()],truncated:true};
  seen.add(next);cursor=next;
 }
 return {products:[...products.values()],truncated:true};
}
export function createHandler(env, request=fetch) {
 const call = (url, options) => request(url,{...options,redirect:'error',signal:AbortSignal.timeout(12000)});
 return async req=>{
  const origin=req.headers.get('origin');
  if(origin && origin!==ORIGIN)return reply(403,{error:'forbidden'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(req.method!=='POST')return reply(405,{error:'method_not_allowed'});
  const authorization=req.headers.get('authorization');
  if(!authorization || !/^Bearer [^\s]+$/.test(authorization))return reply(401,{error:'unauthorized'});
  try {
   const base=env('SUPABASE_URL'), key=env('SUPABASE_ANON_KEY');
   if(!base||!key)return reply(503,{error:'configuration_error'});
   const headers={authorization,apikey:key};
   const user=await call(base+'/auth/v1/user',{method:'GET',headers});
   if(!user.ok || typeof (await user.json()).id!=='string')return reply(401,{error:'unauthorized'});
   const admin=await call(base+'/rest/v1/rpc/is_admin',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:'{}'});
   if(!admin.ok || await admin.json()!==true)return reply(403,{error:'forbidden'});
   const token=env('GUMROAD_ACCESS_TOKEN');
   if(!token)return reply(200,{configured:false,products:[]});
   return reply(200,{configured:true,...await loadCatalog(call,token)});
  } catch {return reply(502,{error:'catalog_unavailable'});}
 };
}
