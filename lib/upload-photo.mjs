// Photo bytes go directly to storage; the application API sees metadata only.
export async function uploadPhoto(token,job,request,getStorage){
 const send=body=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const reserved=await request(`albums/${token}/photos`,send({uploadId:job.id,type:job.file.type,size:job.file.size}));
 if(reserved.ready)return;
 if(!reserved.uploaded){
  const {error}=await getStorage().from(reserved.bucket).uploadToSignedUrl(reserved.key,reserved.uploadToken,job.file,{contentType:job.file.type,cacheControl:'60'});
  if(error)throw new Error('The photo could not reach cloud storage. Keep this page open and retry.');
 }
 await request(`albums/${token}/photos/${reserved.id}/complete`,send({uploadId:job.id}));
}
