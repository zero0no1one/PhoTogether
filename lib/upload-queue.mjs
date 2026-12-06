export function photoFileError(file){
 if(!file.size)return 'This photo is empty. Choose another file.';
 if(file.size>15*1024*1024)return 'Choose a photo smaller than 15 MB.';
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))return 'Use JPEG, PNG, or WebP, or take a new photo.';
 return undefined;
}
// A blob URL retains the underlying photo until explicitly revoked.
export function discardJobs(jobs,discard,revoke){
 return jobs.filter(job=>{if(!discard(job))return true;revoke(job.preview);job.file=null;return false});
}
