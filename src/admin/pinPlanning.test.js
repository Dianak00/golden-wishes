import assert from 'node:assert/strict';
import test from 'node:test';
import {newPinDraft,pinPlanPayload} from './pinPlanning.js';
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
