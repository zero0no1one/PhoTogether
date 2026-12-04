import {env} from 'cloudflare:workers';
import {getChatGPTUser} from '../../chatgpt-auth';
export const dynamic='force-dynamic';
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
class HttpError extends Error{constructor(public status:number,message:string){super(message)}}
function fail(status:number,message:string):never{throw new HttpError(status,message)}
type EventRow={id:string;owner:string;token:string;name:string;date:string;closed:number;created:number};
async function route(req:Request,{params}:{params:Promise<{path:string[]}>}){
 const db=env.DB!,bucket=env.BUCKET!;const parts=(await params).path;const url=new URL(req.url);const method=req.method;
 if(method!=='GET' && req.headers.get('origin')!==url.origin) return json({error:'Please use this website to make changes.'},403);
 try{
 if(parts[0]==='me') {const u=await getChatGPTUser();return json({user:u?{name:u.displayName}:null})}
 if(!db||!bucket)fail(503,'Cloud storage is not available yet. Please try again shortly.');
 if(parts[0]==='events'){
  const user=await getChatGPTUser();if(!user)fail(401,'Sign in to manage your events.');
  if(parts.length===1&&method==='GET'){const r=await db.prepare('SELECT e.*, (SELECT count(*) FROM photos p WHERE p.event_id=e.id AND p.ready=1) AS photoCount FROM events e WHERE owner=? ORDER BY created DESC').bind(user.userId).all();return json({events:r.results})}
  if(parts.length===1&&method==='POST'){
   const body=await req.json() as {name?:string;date?:string};const name=typeof body.name==='string'?body.name.trim():'';if(!name||name.length>100)fail(400,'Use an event name between 1 and 100 characters.');const date=body.date||'';if(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))fail(400,'Choose a valid date.');
   const count=await db.prepare('SELECT count(*) n FROM events WHERE owner=?').bind(user.userId).first<{n:number}>();if(count!.n>=50)fail(400,'You can create up to 50 events.');
   const id=crypto.randomUUID(),token=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');await db.prepare('INSERT INTO events(id,owner,token,name,date,created) VALUES(?,?,?,?,?,?)').bind(id,user.userId,token,name,date,Date.now()).run();return json({id,token},201);
  }
  const event=await db.prepare('SELECT * FROM events WHERE id=? AND owner=?').bind(parts[1],user.userId).first<EventRow>();if(!event)fail(404,'Event not found.');
  if(parts.length===2&&method==='PATCH'){const body=await req.json() as {closed?:boolean};if(typeof body.closed!=='boolean')fail(400,'Choose an upload status.');await db.prepare('UPDATE events SET closed=? WHERE id=?').bind(body.closed?1:0,event.id).run();return json({ok:true})}
  if(parts[2]==='photos'&&parts[3]&&method==='DELETE'){const photo=await db.prepare('SELECT key FROM photos WHERE id=? AND event_id=? AND ready=1').bind(parts[3],event.id).first<{key:string}>();if(!photo)fail(404,'Photo not found.');await bucket.delete(photo.key);await db.prepare('DELETE FROM photos WHERE id=? AND event_id=?').bind(parts[3],event.id).run();return json({ok:true})}
 }
 if(parts[0]==='albums'){
  const event=await db.prepare('SELECT * FROM events WHERE token=?').bind(parts[1]).first<EventRow>();if(!event)fail(404,'This event link is invalid. Ask the organizer for a new QR code.');
  if(parts.length===2&&method==='GET'){
   const user=await getChatGPTUser();const offset=Math.max(0,Math.min(2000,parseInt(url.searchParams.get('offset')||'0')||0));const r=await db.prepare('SELECT id,created FROM photos WHERE event_id=? AND ready=1 ORDER BY created DESC,id DESC LIMIT 41 OFFSET ?').bind(event.id,offset).all();const count=await db.prepare('SELECT count(*) n FROM photos WHERE event_id=? AND ready=1').bind(event.id).first<{n:number}>();return json({event:{id:event.id,name:event.name,date:event.date,closed:!!event.closed,photoCount:count!.n,isOwner:user?.userId===event.owner},photos:r.results.slice(0,40),hasMore:r.results.length>40});
  }
  if(parts[2]==='photos'&&parts[3]&&method==='GET'){
   const p=await db.prepare('SELECT key,type FROM photos WHERE id=? AND event_id=? AND ready=1').bind(parts[3],event.id).first<{key:string;type:string}>();if(!p)fail(404,'Photo not found.');const obj=await bucket.get(p.key);if(!obj)fail(404,'Photo not found.');return new Response(obj.body,{headers:{'Content-Type':p.type,'Content-Length':String(obj.size),'Cache-Control':'private, max-age=60','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...(url.searchParams.has('download')?{'Content-Disposition':`attachment; filename="photogether-${parts[3]}.${p.type==='image/jpeg'?'jpg':p.type==='image/png'?'png':'webp'}"`}:{})}});
  }
  if(parts[2]==='photos'&&parts.length===3&&method==='POST'){
   if(event.closed)fail(403,'The organizer has closed uploads for this event.');
   const upload=req.headers.get('x-upload-id')||'';if(!/^[a-zA-Z0-9-]{16,80}$/.test(upload))fail(400,'Invalid upload identifier.');
   const existing=await db.prepare('SELECT id,key,ready,created FROM photos WHERE event_id=? AND upload_id=?').bind(event.id,upload).first<{id:string;key:string;ready:number;created:number}>();if(existing?.ready)return json({id:existing.id});if(existing){if(existing.created>Date.now()-600000)fail(409,'This photo is still uploading. Wait a moment and retry.');await bucket.delete(existing.key);await db.prepare('DELETE FROM photos WHERE id=? AND ready=0').bind(existing.id).run()}
   const ip=req.headers.get('cf-connecting-ip')||'local';const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ip)))).map(n=>n.toString(16).padStart(2,'0')).join('');const now=Date.now();const rateKey=`${event.id}:${hash}:${Math.floor(now/60000)}`;
   const rate=await db.prepare('INSERT INTO rates(key,count,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(rateKey,now+120000).first<{count:number}>();if(rate!.count>120)fail(429,'Too many uploads. Please wait a minute and retry.');
   await db.prepare('DELETE FROM rates WHERE expires<?').bind(now).run();
   const max=15*1024*1024;if(Number(req.headers.get('content-length')||0)>max)fail(413,'Choose a photo smaller than 15 MB.');
   if(!req.body)fail(400,'Choose a photo.');const reader=req.body.getReader();const chunks:Uint8Array[]=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();fail(413,'Choose a photo smaller than 15 MB.')}chunks.push(value)}
   const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length}let type='';if(size>3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)type='image/jpeg';else if(size>8&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))type='image/png';else if(size>12&&new TextDecoder().decode(bytes.slice(0,4))==='RIFF'&&new TextDecoder().decode(bytes.slice(8,12))==='WEBP')type='image/webp';if(!type)fail(415,'Use JPEG, PNG, or WebP. You can also take a new photo here.');
   const id=crypto.randomUUID(),key=`${event.id}/${id}`;
   const inserted=await db.prepare('INSERT INTO photos(id,event_id,upload_id,key,type,size,created) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM events WHERE id=? AND closed=0) AND (SELECT count(*) FROM photos WHERE event_id=?)<2000').bind(id,event.id,upload,key,type,size,now,event.id,event.id).run();if(!inserted.meta.changes)fail(409,'This album is full or uploads have been closed.');
   try{await bucket.put(key,bytes,{httpMetadata:{contentType:type}});await db.prepare('UPDATE photos SET ready=1 WHERE id=?').bind(id).run()}catch(err){await bucket.delete(key).catch(()=>{});await db.prepare('DELETE FROM photos WHERE id=?').bind(id).run();throw err}
   return json({id},201);
  }
 }
 return json({error:'Not found.'},404);
 }catch(err){if(err instanceof HttpError)return json({error:err.message},err.status);console.error('Request failed',err);return json({error:'Something went wrong. Please try again.'},500)}
}
export const GET=route,POST=route,PATCH=route,DELETE=route;
