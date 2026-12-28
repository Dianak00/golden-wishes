import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {recipe,imageRequest,generateDay} from './cloud-art.mjs';
const credentials={account:'a'.repeat(32),token:'fake',freePlanConfirmed:true};
test('fixed endpoint and multipart image request; direct base64 image response',async()=>{
 const entry=recipe('2026-12-20',1);
 assert.equal(entry.category,'Christmas');
 const bytes=Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(2997)]);
 const r=await imageRequest(credentials.account,credentials.token,entry,async(url,options)=>{
   assert.match(url,/api\.cloudflare\.com\/client\/v4\/accounts\/[a-f0-9]{32}\/ai\/run\/@cf\/black-forest-labs\/flux-2-klein-4b$/);
   assert.equal(options.headers.Authorization,'Bearer fake');
   assert.equal(options.body.get('width'),'1024');
   assert.equal(options.body.get('height'),'1792');
   assert.equal(options.body.get('prompt'),entry.prompt);
   return new Response(JSON.stringify({success:true,result:{image:bytes.toString('base64')}}));
 });
 assert.equal(r.ext,'jpg');assert.deepEqual(r.bytes,bytes);
});
test('maximum attempts and resume, seasonal mix, no paid fallback',async()=>{
 const root=await mkdtemp(join(tmpdir(),'gw-cloud-'));
 try{
  let requests=0;
  const mock=async()=>{requests++;return {bytes:Buffer.from('mock artwork'),ext:'jpg'}};
  await generateDay(root,'2026-12-20',2,credentials,mock);
  await generateDay(root,'2026-12-20',2,credentials,mock);
  assert.equal(requests,2);
  const [m]=JSON.parse(await readFile(join(root,'cloud-2026-12-20-1','manifest.json'),'utf8'));
  assert.equal(m.category,'Christmas');assert.equal(m.image,'artwork.jpg');assert.equal(m.price_usd,1.49);assert.notEqual(recipe("2026-12-20",1).motion_style,recipe("2026-12-20",2).motion_style);
  await assert.rejects(generateDay(root,'2026-12-21',3,credentials,mock),/Maximum/);
  await assert.rejects(generateDay(root,'2026-12-21',2,{...credentials,freePlanConfirmed:false},mock),/Free plan/);
  await assert.rejects(generateDay(root,'2026-12-21',1,credentials,async()=>{throw Error('network down')}),/network down/);
  await generateDay(root,'2026-12-21',1,credentials,mock);
  assert.equal(requests,2);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('New Year seasonal designs use distinct rich scenes, palettes, and typography layouts',()=>{
 const entries=[];
 for(let day=22;day<=26;day++)for(let slot=1;slot<=2;slot++)entries.push(recipe('2026-12-'+day,slot));
 assert.ok(entries.every(p=>p.category==='New Year'&&p.visual_style==='rich-new-year'&&p.title.includes('2027')&&p.prompt.includes('no empty black band')));
 assert.equal(new Set(entries.map(p=>p.title)).size,entries.length);
 assert.equal(new Set(entries.map(p=>p.motion_style)).size,4);
 assert.equal(new Set(entries.map(p=>p.text_layout)).size,3);
 assert.equal(recipe('2027-01-01',1).category,'New Year');
 assert.equal(recipe('2026-12-21',1).category,'Christmas');
});

test('editorial directions rotate across seasons without a fixed typography position',()=>{
 const entries=[];
 for(let day=24;day<=26;day++)for(let slot=1;slot<=2;slot++)entries.push(recipe('2026-12-'+day,slot));
 assert.equal(new Set(entries.map(p=>p.design_profile)).size,6);
 assert.ok(new Set(entries.map(p=>p.text_layout)).size>=2);
 assert.notEqual(recipe('2026-12-24',1).design_profile,recipe('2026-12-24',2).design_profile);
 const later=recipe('2027-03-05',2);
 assert.ok(later.design_profile);
 assert.ok(later.prompt.includes('pocket'));
});


test('cinematic slot rotates narrative modes, keeps cost and ids, and preserves historical recipes',()=>{
 const entries=[];
 for(let i=25;i<=26;i++){
  const day='2026-12-'+i;
  const standard=recipe(day,1), story=recipe(day,2);
  assert.equal(standard.cinematic,undefined);
  assert.ok(['countdown','firework'].includes(story.cinematic));
  assert.equal(story.id,'cloud-'+day+'-2-new-year');
  assert.equal(story.price_usd,1.49);
  assert.match(story.prompt,/Cinematic mini-story/);
  entries.push(story.cinematic);
 }
 assert.equal(new Set(entries).size,2);
 assert.equal(recipe('2026-12-24',2).cinematic,undefined);
 const modes=new Set();
 for(let i=1;i<=28;i++)modes.add(recipe('2027-03-'+String(i).padStart(2,'0'),2).cinematic);
 assert.ok(modes.size>=4);
});


test('new daily pair: independent concepts, genuine interactive package, and no extra quota',()=>{
 const modes=new Set(),experiences=new Set();
 for(let i=27;i<=28;i++){
   const d='2026-12-'+i,a=recipe(d,1),b=recipe(d,2);
   assert.equal(a.category,'New Year');assert.equal(a.interactive_html,false);
   assert.equal(b.interactive_html,true);assert.notEqual(a.category,b.category);
   assert.notEqual(a.prompt,b.prompt);assert.equal(a.visual_style,'jewel-new-year');assert.equal(a.storyboard,undefined);assert.equal(b.storyboard,undefined);
   assert.equal(a.price_usd,1.49);assert.equal(b.price_usd,1.49);
   modes.add(b.cinematic);experiences.add(b.experience);
 }
 assert.equal(modes.size,1);assert.equal(experiences.size,2);
 assert.equal(recipe('2026-12-27',1).cinematic,'firework');
 assert.equal(recipe('2026-12-27',2).cinematic,'gift');
});

test('storyboard swaps dimensions, using one request for three scenes',async()=>{
 const entry={...recipe('2027-01-08',1),storyboard:3,prompt:'LEFT PANEL scene one MIDDLE PANEL scene two RIGHT PANEL scene three'},bytes=Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(2997)]);
 let calls=0;
 await imageRequest(credentials.account,credentials.token,entry,async(_,options)=>{
   calls++;assert.equal(options.body.get('width'),'1792');assert.equal(options.body.get('height'),'1024');
   assert.match(options.body.get('prompt'),/LEFT PANEL.*MIDDLE PANEL.*RIGHT PANEL/);
   return new Response(JSON.stringify({success:true,result:{image:bytes.toString('base64')}}));
 });
 assert.equal(calls,1);
});

test('photographic gift uses only one portrait background and a matched gift composited locally',async()=>{
 const gift=recipe('2026-12-27',2);
 assert.equal(gift.visual_style,'gift-opening-v6');
 assert.equal(gift.interactive_html,true);
 assert.equal(gift.storyboard,undefined);
 assert.match(gift.prompt,/matched gift and its opening motion/);
 assert.match(gift.prompt,/Completely EMPTY of gift boxes, lids/);
 assert.equal(gift.price_usd,1.49);
 const bytes=Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(2997)]);
 let calls=0;
 await imageRequest(credentials.account,credentials.token,gift,async(_,options)=>{
   calls++;assert.equal(options.body.get('width'),'1024');assert.equal(options.body.get('height'),'1792');
   return new Response(JSON.stringify({success:true,result:{image:bytes.toString('base64')}}));
 });
 assert.equal(calls,1);
 const variants=new Set(),prompts=new Set();
 for(let month=1;month<=3;month++)for(let day=1;day<=28;day++){
   let d='2027-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
   for(let slot=1;slot<=2;slot++){let e=recipe(d,slot);if(e.visual_style==='gift-opening-v6'){variants.add(e.gift_variant);prompts.add(e.prompt)}}
 }
 assert.equal(variants.size,0);assert.equal(prompts.size,0);
 assert.equal(recipe('2026-12-28',1).visual_style,'jewel-new-year');
 assert.equal(recipe('2026-12-28',2).visual_style,'gift-opening-v6');
});

test('fresh seasonal and everyday cards no longer reuse either fixed hero asset',()=>{
 const days=['2026-12-29','2026-12-30','2026-12-31',...Array.from({length:5},(_,i)=>'2027-01-0'+(i+1))];
 const a=days.map(d=>recipe(d,1)),b=days.map(d=>recipe(d,2));
 for(const cards of [a,b]){
  assert.equal(new Set(cards.map(e=>e.title)).size,8);
  assert.equal(new Set(cards.map(e=>e.prompt)).size,8);
  assert.ok(new Set(cards.map(e=>e.design_profile)).size>=6);
  assert.ok(new Set(cards.map(e=>e.cinematic)).size>=4);
 }
 for(const e of [...a,...b]){
  assert.equal(e.price_usd,1.49);
  assert.ok(!['jewel-new-year','gift-opening-v6'].includes(e.visual_style));
  assert.equal(e.gift_variant,undefined);assert.equal(e.jewel_variant,undefined);
  assert.equal(e.storyboard,undefined);
 }
 assert.ok(a.every(e=>e.category==='New Year'&&!e.interactive_html));
 assert.ok(b.every(e=>e.interactive_html));
});

test('later rotations introduce a different visual treatment while preserving the seasonal category',()=>{
 const start=recipe('2027-01-07',2), later=recipe('2027-01-23',2);
 assert.notEqual(start.title,later.title);assert.notEqual(start.prompt,later.prompt);
 assert.equal(recipe('2027-02-10',1).category,'Valentine');
});
