// Export only publicly listed premium greetings. No Pinterest credentials or write API.
import {mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const BASE='https://dianak00.github.io/golden-wishes/generated-premium/';
const ID=/^gw-generated-cloud-\d{4}-\d{2}-\d{2}-[12]-[a-z0-9-]+-motion-v2$/;
const must=(ok,msg)=>{if(!ok)throw Error(msg);};
const tz='Europe/Chisinau';
const formatter=new Intl.DateTimeFormat('en-GB',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function parts(date){return Object.fromEntries(formatter.formatToParts(date).filter(x=>x.type!=='literal').map(x=>[x.type,Number(x.value)]));}
export function slot(now,index){
  const local=parts(now);
  const naive=Date.UTC(local.year,local.month-1,local.day+1+Math.floor(index/2),index%2===0?11:18,0,0);
  const preview=parts(new Date(naive));
  const offset=Date.UTC(preview.year,preview.month-1,preview.day,preview.hour,preview.minute,preview.second)-naive;
  return new Date(naive-offset).toISOString().slice(0,19);
}
function isPurchase(s){
  try{const u=new URL(s);return u.protocol==='https:'&&u.host==='dseller.gumroad.com'&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/l\/[A-Za-z0-9_-]+\/?$/.test(u.pathname);}catch{return false;}
}
const limit=(s,n)=>Array.from(s).slice(0,n).join('');
const csvCell=s=>'"'+String(s).replaceAll('"','""')+'"';
export function makeCsv(cards,board,now){
  must(typeof board==='string'&&board.trim().length>0&&board.length<=100&&!/[\r\n]/.test(board),'Invalid board name');
  const header=['Title','Media URL','Pinterest board','Thumbnail','Description','Link','Publish date','Keywords'];
  const rows=cards.map((p,i)=>{
    must(ID.test(p?.id)&&((p.price===1.5&&p.currency==='EUR')||(p.price===1.49&&p.currency==='USD'))&&isPurchase(p.purchaseUrl)&&typeof p.title==='string'&&p.title.trim()&&typeof p.description==='string'&&typeof p.category==='string','Invalid catalog card');
    const title=limit(p.title+' | Animated Greeting Card',100);
    const description=limit(p.description.replace(/\s+/g,' ')+' Digital download on Gumroad.',500);
    const keywords=[p.category+' wishes','animated greeting card','digital greeting card','luxury greeting','Golden Wishes'].join(', ');
    return [title,BASE+p.id+'/preview.mp4',board,'00:02',description,p.purchaseUrl,slot(now,i),keywords];
  });
  return [header,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
export class PendingDeployment extends Error {}
export async function readLiveCatalog(fetcher,expected=[],pause=ms=>new Promise(r=>setTimeout(r,ms))){
  must(Array.isArray(expected)&&expected.every(id=>ID.test(id)),'Invalid pending deployment IDs');
  for(let attempt=0;attempt<(expected.length?10:1);attempt++){
    try{
      const response=await fetcher(BASE+'catalog.json?refresh='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(15000)});
      must(response.ok,'Public site catalog unavailable.');
      const catalog=await response.json();
      must(Array.isArray(catalog)&&catalog.length&&catalog.every(p=>ID.test(p?.id))&&new Set(catalog.map(p=>p.id)).size===catalog.length,'Invalid or empty catalog');
      if(expected.every(id=>catalog.some(p=>p.id===id)))return catalog;
    }catch(e){if(!expected.length)throw e;}
    if(attempt<9){console.log('Waiting for updated public catalog...');await pause(20000);}
  }
  throw new PendingDeployment('Website deployment still propagating. Pending receipt retained for next sync.');
}
export async function run(folder,board,fetcher=fetch,now=new Date(),expected=[]){
  const catalog=await readLiveCatalog(fetcher,expected);
  await mkdir(folder,{recursive:true});
  const previous=(await readdir(folder)).filter(n=>/^pinterest-[0-9a-f]{16}\.csv$/.test(n));
  const exported=new Set();
  for(const name of previous){
    const text=await readFile(join(folder,name),'utf8');
    for(const m of text.matchAll(/generated-premium\/(gw-generated-cloud-\d{4}-\d{2}-\d{2}-[12]-[a-z0-9-]+-motion-v2)\/preview\.mp4/g))exported.add(m[1]);
  }
  const cards=catalog.filter(p=>!exported.has(p.id)).sort((a,b)=>String(a.id).localeCompare(String(b.id))).slice(0,60);
  if(!cards.length){console.log('No new items. Existing CSV exports retained; do not import an already submitted CSV again.');return;}
  const csv=makeCsv(cards,board,now);
  for(const p of cards){
    const res=await fetcher(BASE+p.id+'/preview.mp4',{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(30000)});
    must(res.ok&&res.headers.get('content-type')?.toLowerCase().startsWith('video/mp4'),'Public video unavailable for '+p.id);
  }
  const hash=createHash('sha256').update(cards.map(p=>p.id).join('\n')).digest('hex').slice(0,16);
  const path=join(folder,'pinterest-'+hash+'.csv');
  await writeFile(path,csv,{encoding:'utf8',flag:'wx'});
  console.log('CSV ready: '+path);
  for(let i=0;i<cards.length;i++)console.log(cards[i].title+' | '+slot(now,i)+' UTC');
  console.log('Nothing sent to Pinterest. Upload this CSV once to approve these scheduled Pins.');
  return path;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [folder,board,pending]=process.argv.slice(2);
  if(!folder||!board){console.error('Usage: node export-pinterest.mjs <folder> <board> [pending-receipt]');process.exitCode=1;}
  else (async()=>{
    const expected=pending?JSON.parse((await readFile(pending,'utf8')).replace(/^\uFEFF/,'')).ids:[];
    must(!pending||Array.isArray(expected)&&expected.length>0,'Invalid pending receipt');
    await run(resolve(folder),board,fetch,new Date(),expected);
  })().catch(e=>{console.error(e.message);process.exitCode=e instanceof PendingDeployment?2:1;});
}
