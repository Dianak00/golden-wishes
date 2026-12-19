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
export function normalizeCatalog(data) {
 if(data?.success!==true || !Array.isArray(data.products)) throw new Error('invalid_response');
 return {products:data.products.slice(0,200).filter(p=>p && typeof p.id==='string' && p.id).map(p=>({
  id:clean(p.id,200),name:clean(p.name,300),price:clean(p.formatted_price,100),
  published:typeof p.published==='boolean'?p.published:null,
  url:safeUrl(p.short_url)
 })),truncated:data.products.length>200 || Boolean(data.next_page_url || data.next_page_key)};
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
   const result=await call('https://api.gumroad.com/v2/products',{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'}});
   if(!result.ok)return reply(502,{error:'catalog_unavailable'});
   return reply(200,{configured:true,...normalizeCatalog(await result.json())});
  } catch {return reply(502,{error:'catalog_unavailable'});}
 };
}
