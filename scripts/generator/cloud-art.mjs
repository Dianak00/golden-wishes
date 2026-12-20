// Cloudflare Workers AI free-plan artwork generation. No paid-plan fallback.
// Credentials enter only via stdin; prompts and original artwork stay local.
import {mkdir,readFile,writeFile,rename,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const MODEL='@cf/black-forest-labs/flux-2-klein-4b';
const W=1024,H=1792;
const THEMES=[
 ['Birthday',['Happy','Birthday'],'May your day sparkle with joy and beautiful memories.','a luxurious ivory birthday cake with blush peonies, gold candles and crystal tableware','a black and gold celebration with champagne-colored balloons, satin ribbons and elegant cake','a lavender and rose gold cake display with orchids and delicate fairy lights'],
 ['Love',['All My','Love'],'You make every ordinary moment extraordinary.','velvet red roses with warm candles and golden satin ribbon','blush garden roses and pearls with pink champagne tones','white roses in a moonlit setting with silver crystal lanterns'],
 ['Thank You',['Thank','You'],'Your kindness made my world a little brighter.','cream hydrangeas wrapped with a champagne silk bow on warm stone','sunflowers with amber glass and warm afternoon light','pink tulips on a pale silk table with a gold ribbon'],
 ['Anniversary',['Happy','Anniversary'],'Here’s to more beautiful memories together.','two sparkling crystal glasses with white roses and soft gold lighting','a romantic arrangement of orchids and golden rings on ivory silk','luxurious ruby roses and two candles on dark polished wood'],
 ['Good Morning',['Good','Morning'],'May today bring you warmth, peace and little moments of happiness.','a vintage teacup with a fresh bouquet and beautiful warm sunrise','a sunlit elegant breakfast table with coffee and pink roses','a peaceful garden terrace with porcelain coffee and golden morning light'],
 ['Congratulations',['Congratulations'],'You deserve every wonderful thing coming your way.','elegant gold balloons and ivory flowers with falling golden confetti','a refined crystal award display with champagne-colored ribbon','a vibrant peony centerpiece with sparkling gold celebratory decor'],
 ['Get Well Soon',['Get Well','Soon'],'Sending warmth, strength and brighter days ahead.','pastel garden flowers and soft warm sunlight on an elegant table','white daisies and lavender with a warm cup of tea','gentle pink roses and delicate cream linen in a cozy room'],
 ['Friendship',['For a','Dear Friend'],'Life is more beautiful with a friend like you.','two porcelain teacups and a bouquet of colorful garden flowers','warm blush roses with two beautifully wrapped gifts','a floral picnic still life with sunlit soft linen and wildflowers'],
 ['Christmas',['Merry','Christmas'],'May your holidays be filled with love, warmth and wonder.','a magnificent gold-decorated Christmas tree, cozy fireplace, snow beyond the tall window and elegant presents','a luxury candlelit Christmas table with fir branches and champagne ornaments','a snowy Christmas chalet interior with velvet red decorations and glowing lanterns'],
 ['New Year',['Happy','New Year'],'May the coming year bring happiness, peace and beautiful new beginnings.','golden fireworks through a floor-to-ceiling window, sparkling crystal flutes and elegant black marble','golden party decorations, mirror-like crystal, shimmering confetti and cinematic midnight fireworks','luxury gold and ivory New Year still life with a clock, sparkling fairy lights and satin ribbons'],
 ['Valentine',['Happy','Valentine’s Day'],'You are my favorite part of every day.','deep red roses, heart-shaped luxury chocolate box and candlelight','pink peonies, rose petals on cream silk and golden jewelry','luxurious burgundy floral display with crystal lights and satin hearts'],
 ['Easter',['Happy','Easter'],'May this season bring new hope, joy and beautiful beginnings.','an elegant spring floral arrangement with pastel decorative eggs and natural sunlight','a luxury Easter table with cream tulips and gold painted eggs','fresh spring daffodils with soft blue porcelain and delicate ribbons']
];
const COLORS=['golden amber and ivory','rose gold and blush','deep burgundy and champagne','soft warm cream and bronze','emerald and golden light','midnight blue and silver'];
const digest=b=>createHash('sha256').update(b).digest('hex');
const slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export function recipe(day,slot){
  const [year,month,date]=day.split('-').map(Number),n=Math.floor(Date.UTC(year,month-1,date)/86400000);
  // Reserve one slot during the relevant seasonal window, otherwise rotate occasions.
  let theme=(n*2+slot)%8;
  if(slot===1){
    if(month===12&&date<=25)theme=8;
    else if(month===12&&date>=26||month===1&&date<=5)theme=9;
    else if(month===2&&date<=14)theme=10;
    else if(month===4&&date<=20)theme=11;
  }
  const [category,headline,message,...scenes]=THEMES[theme];
  const scene=scenes[Math.floor(n/4+slot)%scenes.length],color=COLORS[(n+slot)%COLORS.length];
  const seed=parseInt(digest(day+'|'+slot).slice(0,7),16);
  const prompt=`Vertical 9:16 premium greeting card BACKGROUND, luxury editorial photography, ${scene}, color palette ${color}, photorealistic tactile details, cinematic depth of field. Composition is essential: objects and flowers occupy LOWER 60 percent only, upper 40 percent plain uncluttered dark softly lit negative space for later typography, main subject near bottom, subtle decorative glimmers along edges. Beautiful dramatic professional lighting, high detail, no text, no typography, no letters, no logo, no watermark, no people.`;
  return {id:`cloud-${day}-${slot}-${slug(category)}`,title:`${category} – ${color.replace(/\b\w/g,c=>c.toUpperCase())}`,headline,message,category,keywords:[category.toLowerCase(),'animated greeting card','luxury digital card','MP4','GIF'],price_eur:1.5,motion_style:(n*2+slot)%6,prompt,seed};
}
export async function imageRequest(account,token,entry,fetcher=fetch){
  if(!/^[a-f0-9]{32}$/i.test(account))throw new Error('Invalid Cloudflare Account ID');
  const form=new FormData();
  for(const [k,v] of Object.entries({prompt:entry.prompt,width:W,height:H,seed:entry.seed}))form.append(k,String(v));
  const res=await fetcher(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`,{method:'POST',headers:{Authorization:'Bearer '+token},body:form,signal:AbortSignal.timeout(120000),redirect:'error'});
  if(!res.ok)throw new Error(`Cloudflare generation failed (HTTP ${res.status}). No automatic retry or paid fallback.`);
  const js=await res.json(),encoded=js.result?.image;
  if(js.success===false||typeof encoded!=='string'||encoded.length>25_000_000)throw new Error('Cloudflare returned no valid image');
  const bytes=Buffer.from(encoded,'base64');
  let ext;
  if(bytes.subarray(0,3).equals(Buffer.from([255,216,255])))ext='jpg';
  else if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))ext='png';
  else throw new Error('Unexpected image format');
  if(bytes.length<2000||bytes.length>15_000_000)throw new Error('Unexpected image size');
  return {bytes,ext};
}
async function exists(p){try{await stat(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
export async function generateDay(root,day,count,credentials,request=imageRequest){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||![1,2].includes(count))throw new Error('Maximum two images per day');
  if(credentials.freePlanConfirmed!==true)throw new Error('Cloudflare Workers Free plan confirmation required');
  await mkdir(root,{recursive:true});
  for(let slot=1;slot<=count;slot++){
    const dir=join(root,`cloud-${day}-${slot}`);
    await mkdir(dir,{recursive:true});
    const manifest=join(dir,'manifest.json'),attempt=join(dir,'attempt.json');
    if(await exists(manifest)){console.log('Already generated:',day,slot);continue;}
    const entry=recipe(day,slot);
    // This exclusive marker caps API attempts even after interrupted runs.
    try{await writeFile(attempt,JSON.stringify({day,slot,model:MODEL}),{flag:'wx'});}catch(e){if(e.code==='EEXIST'){console.log('Skipped prior attempt:',day,slot,'(no automatic retry)');continue;}throw e;}
    console.log('Generating original artwork:',entry.category,day,slot);
    const {bytes,ext}=await request(credentials.account,credentials.token,entry);
    const image='artwork.'+ext;
    await writeFile(join(dir,image),bytes,{flag:'wx'});
    const output={...entry,image,source_model:MODEL,source_sha256:digest(bytes)};
    await writeFile(manifest+'.tmp',JSON.stringify([output],null,2),{flag:'wx'});
    await rename(manifest+'.tmp',manifest);
    console.log('Artwork saved privately:',dir);
  }
}
async function cli(){
  const [root,day,count]=process.argv.slice(2);
  if(!root)throw new Error('Queue directory required');
  let input='';for await(const chunk of process.stdin)input+=chunk;
  await generateDay(root,day,Number(count),JSON.parse(input));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)cli().catch(e=>{console.error(e.message);process.exitCode=1;});
