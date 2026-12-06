import {test} from 'node:test';
import assert from 'node:assert/strict';
import {uploadPhoto} from '../lib/upload-photo.mjs';

test('a 5 MB file bypasses the app API and uploads directly to private storage',async()=>{
 const job={id:crypto.randomUUID(),file:new Blob([new Uint8Array(5*1024*1024)],{type:'image/png'})};const requests=[],uploads=[];
 const request=async(path,options)=>{requests.push({path,options});return {id:'photo-id',key:'event/object',uploadToken:'scoped-token',bucket:'event-photos'}};
 const getStorage=()=>({from(bucket){return {async uploadToSignedUrl(...args){uploads.push({bucket,args});return {error:null}}}}});
 await uploadPhoto('event-token',job,request,getStorage);
 assert.equal(uploads.length,1);assert.equal(uploads[0].args[2],job.file);assert.equal(uploads[0].bucket,'event-photos');
 assert.equal(requests.length,2);assert.ok(requests[1].path.endsWith('/complete'));
 for(const req of requests){assert.equal(typeof req.options.body,'string');assert.ok(req.options.body.length<300);assert.equal(req.options.headers['Content-Type'],'application/json')}
 assert.equal(JSON.parse(requests[0].options.body).size,job.file.size);
});
test('retry after a lost completion response never uploads an existing object twice',async()=>{
 const job={id:crypto.randomUUID(),file:new Blob(['photo'],{type:'image/png'})};let calls=0;
 const noStorage=()=>{throw new Error('Must not re-upload')};
 await uploadPhoto('event',job,async(path)=>{calls++;return path.endsWith('/complete')?{id:'id'}:{id:'id',uploaded:true}},noStorage);assert.equal(calls,2);
 calls=0;await uploadPhoto('event',job,async()=>{calls++;return {id:'id',ready:true}},noStorage);assert.equal(calls,1);
});
test('failed storage transfers do not mark photos complete',async()=>{
 let requests=0;
 await assert.rejects(uploadPhoto('event',{id:'id',file:new Blob(['photo'])},async()=>{requests++;return {id:'id',bucket:'event-photos'}},()=>({from:()=>({uploadToSignedUrl:async()=>({error:new Error('offline')})})})),/could not reach cloud storage/);
 assert.equal(requests,1);
});
