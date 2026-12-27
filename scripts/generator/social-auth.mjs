// Local authorization only. No upload, publish, schedule, or account modification.
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const scopes=['https://www.googleapis.com/auth/youtube.readonly','https://www.googleapis.com/auth/youtube.upload'];
const must=(condition,message)=>{if(!condition)throw new Error(message)};
const random=()=>randomBytes(32).toString('base64url');
export function pkce(verifier){return createHash('sha256').update(verifier).digest('base64url')}
export function parseDesktopClient(json){
  const c=json?.installed;
  must(c&&typeof c.client_id==='string'&&c.client_id.endsWith('.apps.googleusercontent.com')&&typeof c.client_secret==='string'&&c.client_secret.length>0,'Download the Desktop app OAuth client JSON, not an API key or a web app.');
  return {client_id:c.client_id,client_secret:c.client_secret};
}
export function authorizationUrl(client,redirect,state,verifier){
  return 'https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({client_id:client.client_id,redirect_uri:redirect,response_type:'code',scope:scopes.join(' '),access_type:'offline',prompt:'consent select_account',state,code_challenge:pkce(verifier),code_challenge_method:'S256'});
}
function same(a,b){return typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))}
export function parseCallback(reqUrl,state){
  const u=new URL(reqUrl,'http://127.0.0.1');
  if(u.pathname!=='/oauth2callback'||!same(u.searchParams.get('state'),state))return null;
  if(u.searchParams.has('error'))return {denied:true};
  const code=u.searchParams.get('code');
  return code?{code}:null;
}
async function jsonRequest(url,options={},fetcher=fetch){
  const r=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!r.ok){
    // Only fixed, known provider reason codes are safe to report. Never print a response body or URL.
    const known=new Set(['accessNotConfigured','SERVICE_DISABLED','API_KEY_SERVICE_BLOCKED','ACCESS_TOKEN_SCOPE_INSUFFICIENT','insufficientPermissions','PERMISSION_DENIED','forbidden','channelForbidden','youtubeSignupRequired','accountDisabled','accountUnverified','dailyLimitExceeded','quotaExceeded','rateLimitExceeded','invalid_grant','invalid_client','unauthorized_client','access_denied','invalid_scope','UNAUTHENTICATED']);
    let payload;
    try{payload=await r.json()}catch{}
    const error=payload?.error;
    const candidates=[...(Array.isArray(error?.details)?error.details.map(x=>x?.reason):[]),...(Array.isArray(error?.errors)?error.errors.map(x=>x?.reason):[]),error?.status,typeof error==='string'?error:null];
    const reasons=[...new Set(candidates.filter(x=>known.has(x)))];
    const endpoint=new URL(url).hostname;
    const stage=endpoint==='oauth2.googleapis.com'?'Google token exchange':endpoint==='www.googleapis.com'?'YouTube channel verification':'Instagram profile verification';
    let hint='Check the project, account and granted permissions.';
    if(reasons.some(x=>['accessNotConfigured','SERVICE_DISABLED','API_KEY_SERVICE_BLOCKED'].includes(x)))hint='Enable YouTube Data API v3 in the same Google Cloud project as your OAuth client, then retry.';
    else if(reasons.some(x=>['ACCESS_TOKEN_SCOPE_INSUFFICIENT','insufficientPermissions'].includes(x)))hint='Grant both YouTube read and upload permissions.';
    else if(reasons.includes('youtubeSignupRequired'))hint='Select the Google account with the actual YouTube channel.';
    throw new Error(stage+' failed (HTTP '+r.status+'; '+(reasons.join(', ')||'unknown provider reason')+'). '+hint);
  }
  return r.json();
}
export async function identifyYouTube(token,fetcher=fetch){
  const d=await jsonRequest('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true&maxResults=50',{headers:{Authorization:'Bearer '+token}},fetcher);
  const items=Array.isArray(d?.items)?d.items:(d?.pageInfo?.totalResults===0?[]:null);
  must(items!==null,'YouTube returned an unexpected channel-list response (no items array). Nothing saved.');
  const valid=c=>typeof c?.id==='string'&&/^UC[A-Za-z0-9_-]{22}$/.test(c.id)&&typeof c.snippet?.title==='string';
  if(items.length===0){
    throw new Error('YouTube API returned 0 owned channels for this login. Use the Google account that owns Golden Wishes (not a delegated Studio user) and select the channel during consent. Nothing saved.');
  }
  if(items.length!==1||d.nextPageToken||Number(d.pageInfo?.totalResults)>1){
    const summary=items.filter(valid).slice(0,10).map(c=>c.id+' | '+c.snippet.title.replace(/[\\p{Cc}\\p{Cf}]/gu,' ').slice(0,120)).join('; ');
    throw new Error('YouTube returned multiple or paginated channels (first page: '+items.length+'). Select exactly one Golden Wishes channel during authorization. '+(summary?'Channels: '+summary+'. ':'')+'Nothing saved.');
  }
  const c=items[0];
  must(valid(c),'Invalid channel result.');
  return {id:c.id,title:c.snippet.title};
}
export async function identifyInstagram(token,version,username,fetcher=fetch){
  must(typeof version==='string'&&/^v[0-9]{1,2}\.0$/.test(version),'Enter the Graph API version displayed in Meta, e.g. v25.0.');
  must(typeof token==='string'&&token.length>=20&&!/\s/.test(token),'Invalid Instagram token.');
  must(typeof username==='string'&&/^[a-zA-Z0-9._]{1,30}$/.test(username),'Invalid Instagram username.');
  const d=await jsonRequest('https://graph.instagram.com/'+version+'/me?fields=user_id,username',{headers:{Authorization:'Bearer '+token}},fetcher);
  const id=String(d.user_id||d.id||'');
  must(/^\d+$/.test(id)&&typeof d.username==='string'&&d.username.toLowerCase()===username.toLowerCase(),'Instagram account mismatch. No credentials saved.');
  return {id,username:d.username};
}
export function assertExpectedYouTube(account,expectedId){
  must(typeof expectedId==='string'&&/^UC[A-Za-z0-9_-]{22}$/.test(expectedId),'Enter the exact Golden Wishes channel ID from YouTube advanced settings.');
  must(account?.id===expectedId,'Wrong YouTube channel. Expected '+expectedId+', Google returned '+(account?.id||'unknown')+'. Nothing saved.');
  return account;
}
async function authorize(client,expectedId){
  must(process.platform==='win32','This connection wizard is designed for Windows.');
  const state=random(),verifier=random();
  let resolveCode,rejectCode;
  const result=new Promise((res,rej)=>{resolveCode=res;rejectCode=rej});
  // Bind only to the loopback interface; use a random ephemeral port.
  const server=createServer((req,res)=>{
    const data=parseCallback(req.url,state);
    if(!data){res.writeHead(400,{'Content-Type':'text/plain'});res.end('Invalid callback.');return;}
    res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
    res.end(data.denied?'Authorization cancelled. Return to PowerShell.':'Authorization received. Return to PowerShell.');
    if(data.denied)rejectCode(new Error('Authorization cancelled.'));else resolveCode(data.code);
  });
  await new Promise((res,rej)=>{server.once('error',rej);server.listen(0,'127.0.0.1',res)});
  const redirect='http://127.0.0.1:'+server.address().port+'/oauth2callback';
  const timer=setTimeout(()=>rejectCode(new Error('OAuth authorization timed out.')),300000);
  try{
    const child=spawn('rundll32.exe',['url.dll,FileProtocolHandler',authorizationUrl(client,redirect,state,verifier)],{stdio:'ignore',windowsHide:true});
    child.on('error',()=>rejectCode(new Error('Cannot open Google authorization browser.')));
    const code=await result;
    const response=await jsonRequest('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...client,code,redirect_uri:redirect,grant_type:'authorization_code',code_verifier:verifier})});
    must(typeof response.refresh_token==='string'&&typeof response.access_token==='string','Google did not issue an offline refresh token.');
    const granted=new Set(String(response.scope||'').split(' '));
    must(scopes.every(s=>granted.has(s)),'Required YouTube read and upload permissions not granted.');
    const account=assertExpectedYouTube(await identifyYouTube(response.access_token),expectedId);
    return {provider:'youtube',account,client,refresh_token:response.refresh_token};
  }finally{clearTimeout(timer);server.close();server.closeAllConnections?.();}
}
async function stdin(){
  let body='';for await(const chunk of process.stdin){body+=chunk;must(body.length<=50000,'Invalid input.');}
  return JSON.parse(body.replace(/^\uFEFF/,''));
}
async function main(){
  const mode=process.argv[2];
  if(mode==='youtube'){
    const data=JSON.parse((await readFile(process.argv[3],'utf8')).replace(/^\uFEFF/,''));
    const expectedId=process.argv[4];
    must(typeof expectedId==='string'&&/^UC[A-Za-z0-9_-]{22}$/.test(expectedId),'Valid expected Golden Wishes channel ID required.');
    console.log(JSON.stringify(await authorize(parseDesktopClient(data),expectedId)));
  }else if(mode==='instagram'){
    const {token,version,username}=await stdin();
    const account=await identifyInstagram(token,version,username);
    console.log(JSON.stringify({provider:'instagram',account,version,token}));
  }else{throw new Error('Invalid connection mode.');}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e instanceof SyntaxError?'Invalid JSON input.':e.message);process.exitCode=1;});
