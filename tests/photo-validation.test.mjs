import {test} from 'node:test';
import assert from 'node:assert/strict';
import {imageType,readImagePrefix,validPhotoInput,validEventDate,MAX_PHOTO_BYTES} from '../lib/photo-validation.mjs';
test('photo metadata and actual file prefix validation',()=>{
 const input={uploadId:crypto.randomUUID(),type:'image/png',size:100};
 assert.equal(validPhotoInput(input),true);
 for(const changes of [{size:0},{size:MAX_PHOTO_BYTES+1},{size:1.5},{type:'image/svg+xml'},{uploadId:'bad'}])assert.equal(validPhotoInput({...input,...changes}),false);
 assert.equal(imageType(new Uint8Array([137,80,78,71,13,10,26,10,0])),'image/png');
 assert.equal(imageType(new Uint8Array([255,216,255,0])),'image/jpeg');
 assert.equal(imageType(new TextEncoder().encode('RIFF1234WEBP1234')),'image/webp');
 assert.equal(imageType(new TextEncoder().encode('<svg onload="alert(1)">')),null);
 for(const date of ['', '2026-12-06','2028-02-29'])assert.equal(validEventDate(date),true);
 for(const date of ['2026-02-29','2026-13-01','today',123])assert.equal(validEventDate(date),false);
});
test('signature checking handles a header split across network chunks',async()=>{
 const signature=new Uint8Array([137,80,78,71,13,10,26,10,0]);let cancelled=false;
 const stream=new ReadableStream({start(controller){for(const byte of signature)controller.enqueue(new Uint8Array([byte]));controller.enqueue(new Uint8Array(1000))},cancel(){cancelled=true}});
 const prefix=await readImagePrefix(stream);assert.equal(prefix.length,32);assert.equal(imageType(prefix),'image/png');assert.equal(cancelled,true);
});
