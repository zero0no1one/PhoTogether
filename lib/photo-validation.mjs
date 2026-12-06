export const MAX_PHOTO_BYTES=15*1024*1024;
export const PHOTO_TYPES=['image/jpeg','image/png','image/webp'];
/** @param {ReadableStream<Uint8Array>} stream */
export async function readImagePrefix(stream){
 const reader=stream.getReader(),prefix=new Uint8Array(32);let length=0;
 try{while(length<32){const {value,done}=await reader.read();if(done)break;const part=value.subarray(0,32-length);prefix.set(part,length);length+=part.length}}finally{await reader.cancel()}
 return prefix.subarray(0,length);
}
export function imageType(bytes){
 if(bytes.length>3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(bytes.length>8&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))return 'image/png';
 if(bytes.length>12&&new TextDecoder().decode(bytes.slice(0,4))==='RIFF'&&new TextDecoder().decode(bytes.slice(8,12))==='WEBP')return 'image/webp';
 return null;
}
/** @param {{uploadId?:unknown,type?:unknown,size?:unknown}} input */
export function validPhotoInput({uploadId,type,size}){
 return typeof uploadId==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uploadId)&&typeof type==='string'&&PHOTO_TYPES.includes(type)&&typeof size==='number'&&Number.isInteger(size)&&size>0&&size<=MAX_PHOTO_BYTES;
}
export function validEventDate(value){return value===''||(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value)}
