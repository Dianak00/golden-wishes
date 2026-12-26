import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {recipe,generateDay} from './cloud-art.mjs';
test('new year jewel design and interactive second slot keep price and original daily IDs',()=>{
  const names=new Set(),prompts=new Set();
  for(const day of ['2026-12-27','2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03','2027-01-04','2027-01-05']){
    const a=recipe(day,1),b=recipe(day,2);
    assert.equal(a.visual_style,'jewel-new-year');assert.equal(a.price_usd,1.49);
    assert.deepEqual(a.headline,['Happy','New Year','2027']);
    assert.equal(a.storyboard,undefined);assert.equal(a.cinematic,'firework');
    assert.equal(b.interactive_html,true);assert.equal(b.price_usd,1.49);
    assert.notEqual(a.id,b.id);assert.equal(a.id,'cloud-'+day+'-1-new-year');
    names.add(a.title);prompts.add(a.prompt);
  }
  assert.equal(names.size,10);assert.equal(prompts.size,10);
  assert.notEqual(recipe('2026-12-26',1).visual_style,'jewel-new-year');
  assert.notEqual(recipe('2027-01-06',1).visual_style,'jewel-new-year');
});
test('maximum two image requests and no second requests on retry',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'gw-jewel-'));
  let calls=0;const request=async()=>{calls++;return {bytes:Buffer.alloc(3000),ext:'png'}};
  try{
    const creds={freePlanConfirmed:true};
    await generateDay(dir,'2026-12-27',2,creds,request);
    await generateDay(dir,'2026-12-27',2,creds,request);
    assert.equal(calls,2);
    assert.equal(JSON.parse(await readFile(join(dir,'cloud-2026-12-27-1','manifest.json'),'utf8'))[0].visual_style,'jewel-new-year');
    await assert.rejects(generateDay(dir,'2026-12-27',3,creds,request));
    assert.equal(calls,2);
  }finally{await rm(dir,{recursive:true,force:true})}
});
