import { test } from 'node:test';
import assert from 'node:assert/strict';
import { galleryVideo, galleryImage } from '../src/galleryMedia.js';
test('premium public watermarked preview only', () => {
  const c={ready:true,type:'premium',dynamic:true,preview:'/public/preview.mp4',previewMime:'video/mp4',file:'/private/buyer.mp4',img:'/cover.png'};
  assert.equal(galleryVideo(c),c.preview);
  assert.equal(galleryVideo({...c,preview:null}),null);
  assert.equal(galleryVideo({...c,ready:false}),null);
  assert.equal(galleryVideo({...c,previewMime:'image/png'}),null);
});
test('legacy public mp4 and signed public preview by MIME', () => {
  assert.equal(galleryVideo({ready:true,type:'premium',preview:'/cards/sample.mp4'}),'/cards/sample.mp4');
  assert.equal(galleryVideo({ready:true,type:'free',dynamic:true,preview:'/signed?id=1',previewMime:'video/mp4'}),'/signed?id=1');
  assert.equal(galleryVideo({ready:true,type:'free',format:'MP4',file:'/cards/free.mp4'}),'/cards/free.mp4');
  assert.equal(galleryVideo({ready:true,type:'free',dynamic:true,format:'MP4',file:'/private/free.mp4'}),null);
});
test('public GIF or static cover fallback', () => {
  assert.equal(galleryImage({ready:true,img:'/cover.png',preview:'/approved/gif',previewMime:'image/gif'}),'/approved/gif');
  assert.equal(galleryImage({img:'/cover.png'}),'/cover.png');
  assert.equal(galleryVideo({ready:true,format:'GIF',img:'/free.gif'}),null);
});
