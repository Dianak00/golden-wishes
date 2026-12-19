import assert from 'node:assert/strict';
import test from 'node:test';
import {prepareMarketing} from './marketingPreparation.js';

test('prepares separate copy-ready drafts without inventing a product URL', () => {
 const result = prepareMarketing({title:'Happy New Year 2027', description:' Celebrate together ', seo_title:'Happy New Year', seo_description:'An animated greeting', keywords:['New Year','New Year',' celebration '], price:0,currency:'EUR',storage_path:'private/path'});
 assert.deepEqual(result, {pinterest:{title:'Happy New Year',description:'An animated greeting\n\nNew Year, celebration'},gumroad:{title:'Happy New Year 2027',description:'Celebrate together',price:'0',currency:'EUR',keywords:'New Year, celebration'}});
 assert.ok(!JSON.stringify(result).includes('private/path'));
});
test('limits Pinterest text, handles missing fields and preserves premium pricing', () => {
 const r=prepareMarketing({title:'✨'.repeat(120), description:'x'.repeat(550),price:4.99,currency:'USD',keywords:null});
 assert.equal(Array.from(r.pinterest.title).length,100);
 assert.equal(r.pinterest.description.length,500);
 assert.equal(r.gumroad.price,'4.99');
 assert.deepEqual(prepareMarketing(),{pinterest:{title:'',description:''},gumroad:{title:'',description:'',price:'',currency:'',keywords:''}});
});
