import test from 'node:test';import assert from 'node:assert/strict';import {newestFirst,availableCategories,matchesCategory,categoryLabel} from './catalogView.js';
const card=(day,slot,category,title)=>({id:'gw-generated-cloud-2026-12-'+day+'-'+slot+'-new-year-motion-v2',category,title,audience:'Everyone'});
test('newest generated slot first, static stable, new year collection only for correct year',()=>{
 const a=card(24,1,'New Year','Welcome 2027'),b=card(25,2,'New Year','Happy New Year 2027'),c=card(25,1,'New Year','Happy 2027');
 const d={id:'static',category:'Birthday',title:'Birthday 2027',audience:'For Her & Him'};
 const e={id:'love',category:'Love & Romance',title:'Roses',audience:'For Someone Special'};
 const f={id:'published-free',publishedAt:'2026-12-26T12:00:00Z',category:'Thank You'};
 assert.deepEqual(newestFirst([a,d,c,b,e,f]).map(x=>x.id),[f,b,c,a,d,e].map(x=>x.id));
 assert.ok(availableCategories([a,d,e,f]).includes('2027 Greetings'));
 assert.ok(matchesCategory(a,'2027 Greetings'));assert.ok(matchesCategory(a,'New Year'));assert.ok(!matchesCategory(d,'2027 Greetings'));
 assert.ok(matchesCategory(d,'For Her'));assert.ok(matchesCategory(d,'For Him'));assert.equal(categoryLabel(e),'Love');
});
