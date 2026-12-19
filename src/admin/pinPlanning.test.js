import assert from 'node:assert/strict';
import test from 'node:test';
import {newPinDraft,pinPlanPayload,newGumroadPinDraft,batchPinDrafts,validPinImage} from './pinPlanning.js';
const sample={...newPinDraft({id:'product-id',title:'New year',description:'Greeting'}),board_name:'Celebrations',localTime:'2099-01-01T10:30'};
test('prepares a private plan from saved product fields without links or approval',()=>{
 const result=pinPlanPayload(sample,new Date('2026-01-01'));
 assert.equal(result.title,'New year');
 assert.equal(result.board_name,'Celebrations');
 assert.equal(result.scheduled_at,new Date(sample.localTime).toISOString());
 assert.deepEqual(Object.keys(result).sort(),['product_id','title','description','board_name','destination','scheduled_at'].sort());
});
test('rejects invalid slot and metadata',()=>{
 const now=new Date('2026-01-01');
 for(const patch of [{localTime:'2020-01-01T00:00'},{board_name:' '},{destination:'unknown'},{title:'x'.repeat(101)},{description:'x'.repeat(501)}]) assert.throws(()=>pinPlanPayload({...sample,...patch},now));
});

test('prepares Gumroad listing without local product',()=>{
 const draft={...newGumroadPinDraft({id:'opaque==',name:'Existing greeting',url:'https://seller.gumroad.com/l/card'}),board_name:'Greetings',localTime:'2099-01-01T10:30'};
 const result=pinPlanPayload(draft,new Date('2026-01-01'));
 assert.equal(result.product_id,null);assert.equal(result.gumroad_product_id,'opaque==');assert.equal(result.destination_url,'https://seller.gumroad.com/l/card');
 for(const patch of [{destination:'website'},{product_id:'other'},{destination_url:'https://gumroad.com.evil.test/l/card'},{destination_url:'https://seller.gumroad.com/l/card?secret=x'}])assert.throws(()=>pinPlanPayload({...draft,...patch},new Date('2026-01-01')));
});

test('prepares copy from actual listing and retains public cover only',()=>{
 const source={id:'abc',name:'Gânduri pentru el',description:'30 mesaje pentru persoana iubită',tags:['cadou'],published:true,url:'https://seller.gumroad.com/l/card',image_url:'https://public-files.gumroad.com/cover'};
 const draft=newGumroadPinDraft(source);
 assert.match(draft.description,/30 mesaje/);assert.match(draft.description,/cadou/);assert.match(draft.description,/Descoperă/);
 assert.equal(draft.pin_image_url,source.image_url);
 const result=pinPlanPayload({...draft,board_name:'Love',localTime:'2099-01-01T11:00'},new Date('2026-01-01'));
 assert.equal(result.pin_image_url,source.image_url);
 for(const url of ['https://public-files.gumroad.com.evil.test/img','https://public-files.gumroad.com/img?token=x','https://seller.gumroad.com/l/card'])assert.equal(validPinImage(url),false);
});
test('batch schedules distinct listings, preserves local time, rejects invalid choices',()=>{
 const p={id:'a',name:'Card',published:true,url:'https://seller.gumroad.com/l/card'};
 const now=new Date('2026-01-01');
 const drafts=batchPinDrafts([p,{...p,id:'b'}],'Board','2099-01-01T11:00',2,now);
 assert.deepEqual(drafts.map(d=>d.localTime),['2099-01-01T11:00','2099-01-03T11:00']);
 assert.throws(()=>batchPinDrafts([p,p],'Board','2099-01-01T11:00',2,now));
 assert.throws(()=>batchPinDrafts([{...p,published:false}],'Board','2099-01-01T11:00',2,now));
 assert.throws(()=>batchPinDrafts([p],'Board','2099-01-01T11:00',0,now));
});
