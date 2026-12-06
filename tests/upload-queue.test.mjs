import {test} from 'node:test';
import assert from 'node:assert/strict';
import {photoFileError,discardJobs} from '../lib/upload-queue.mjs';

test('dismissing completed uploads releases their blob URLs and photo buffers',()=>{
 const uploaded={id:'done',state:'uploaded',preview:'blob:done',file:new Blob(['photo'])};
 const failed={id:'failed',state:'failed',preview:'blob:failed',file:new Blob(['photo'])};
 const revoked=[];const remaining=discardJobs([uploaded,failed],job=>job.state==='uploaded',url=>revoked.push(url));
 assert.deepEqual(revoked,['blob:done']);assert.deepEqual(remaining,[failed]);assert.equal(uploaded.file,null);assert.ok(failed.file);
 const cleared=discardJobs(remaining,job=>job.id==='failed',url=>revoked.push(url));
 assert.equal(cleared.length,0);assert.equal(failed.file,null);assert.deepEqual(revoked,['blob:done','blob:failed']);
});
test('invalid and empty photos are rejected before reserving cloud storage',()=>{
 assert.match(photoFileError(new Blob([],{type:'image/png'})),/empty/);
 assert.match(photoFileError({size:15*1024*1024+1,type:'image/jpeg'}),/15 MB/);
 assert.match(photoFileError(new Blob(['photo'],{type:'image/heic'})),/JPEG/);
 assert.equal(photoFileError(new Blob(['photo'],{type:'image/png'})),undefined);
});
