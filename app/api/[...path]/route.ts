import {adminClient,authClient,currentUser,isConfigured,PHOTO_BUCKET} from '@/lib/supabase/server';
import {imageType,readImagePrefix,validPhotoInput,validEventDate} from '@/lib/photo-validation.mjs';
import {isUuid,photoCursor,parsePhotoCursor,photoCursorFilter} from '@/lib/album-pagination.mjs';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=30;
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
class HttpError extends Error{constructor(public status:number,message:string){super(message)}}
function fail(status:number,message:string):never{throw new HttpError(status,message)}
function checked<T>({data,error}:{data:T;error:{message:string}|null}):T{if(error)throw new Error(error.message);return data}
function row<T>(value:T|T[]):T{return Array.isArray(value)?value[0]:value}
type EventRow={id:string;owner:string;token:string;name:string;date:string|null;closed:boolean;created:number};
type PhotoRow={id:string;event_id:string;upload_id:string;key:string;type:string;size:number;status:string;created:number};
async function body(req:Request):Promise<Record<string,unknown>>{
 const reader=req.body?.getReader();if(!reader)fail(400,'Missing request.');let text='',size=0;const decoder=new TextDecoder();
 while(true){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>8192){await reader.cancel();fail(413,'This endpoint accepts photo details only. Upload photo bytes directly to storage.')}text+=decoder.decode(next.value,{stream:true})}
 try{const result=JSON.parse(text+decoder.decode());if(!result||typeof result!=='object'||Array.isArray(result))fail(400,'Invalid request.');return result}catch{fail(400,'Invalid JSON request.')}
}
async function route(req:Request,{params}:{params:Promise<{path:string[]}>}){
 const parts=(await params).path,url=new URL(req.url),method=req.method;
 if(method!=='GET'&&req.headers.get('origin')!==url.origin)return json({error:'Please use this website to make changes.'},403);
 try{
  if(parts[0]==='me'&&method==='GET'){const user=await currentUser();return json({configured:isConfigured(),user:user?{name:user.user_metadata?.name||user.email?.split('@')[0]||'Organizer'}:null})}
  if(!isConfigured())fail(503,'The organizer needs to configure Supabase first. See the deployment guide.');
  if(parts[0]==='auth'&&parts.length===1&&method==='POST'){
   const input=await body(req),client=await authClient();
   if(input.action==='signout'){const {error}=await client.auth.signOut();if(error)throw error;return json({ok:true})}
   const email=typeof input.email==='string'?input.email.trim():'',password=typeof input.password==='string'?input.password:'';
   if(input.action==='updatePassword'){
    const user=await currentUser();if(!user)fail(401,'Open the password reset link from your email first.');if(password.length<8||password.length>128)fail(400,'Use a password between 8 and 128 characters.');
    const {error}=await client.auth.updateUser({password});if(error)fail(400,'Could not update your password. Try a new reset link.');return json({ok:true});
   }
   if(!email||email.length>254)fail(400,'Enter your email address.');
   if(input.action==='reset'){
    const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:url.origin+'/auth/callback?next='+encodeURIComponent('/login?mode=reset')});
    if(error)fail(400,'Could not request a reset email. Please wait and retry.');return json({message:'If this address has an account, a password reset link is on its way.'});
   }
   if(!password||password.length>128)fail(400,'Enter your password.');
   if(input.action==='signup'){
    if(password.length<8)fail(400,'Use a password with at least 8 characters.');
    const {data,error}=await client.auth.signUp({email,password,options:{emailRedirectTo:url.origin+'/auth/callback'}});
    if(error)fail(400,'Could not create the account. Check your details or try signing in.');
    return json({ok:!!data.session,message:data.session?undefined:'Check your email to confirm your account, then sign in.'});
   }
   if(input.action!=='signin')fail(400,'Choose a valid account action.');
   const {error}=await client.auth.signInWithPassword({email,password});if(error)fail(401,'Could not sign in. Check your email, password, and email confirmation.');return json({ok:true});
  }
  const db=adminClient(),storage=db.storage.from(PHOTO_BUCKET);
  if(parts[0]==='events'){
   const user=await currentUser();if(!user)fail(401,'Sign in to manage your events.');
   if(parts.length===1&&method==='GET'){
    const list=checked(await db.from('events').select('*,photos(count)').eq('owner',user.id).eq('photos.status','ready').order('created',{ascending:false}))||[];
    return json({events:list.map(ev=>({...ev,date:ev.date||'',photoCount:ev.photos?.[0]?.count||0,photos:undefined}))});
   }
   if(parts.length===1&&method==='POST'){
    const input=await body(req),name=typeof input.name==='string'?input.name.trim():'',date=input.date||'';
    if(!name||name.length>100)fail(400,'Use an event name between 1 and 100 characters.');if(!validEventDate(date))fail(400,'Choose a valid date.');
    const token=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
    const created=row(checked(await db.rpc('create_photo_event',{p_owner:user.id,p_name:name,p_date:date||null,p_token:token})) as EventRow|EventRow[]);
    return json({id:created.id,token:created.token},201);
   }
   if(!isUuid(parts[1]))fail(404,'Event not found.');
   if(parts[2]==='photos'&&!isUuid(parts[3]))fail(404,'Photo not found.');
   const ev=checked(await db.from('events').select('*').eq('id',parts[1]).eq('owner',user.id).maybeSingle()) as EventRow|null;if(!ev)fail(404,'Event not found.');
   if(parts.length===2&&method==='PATCH'){
    const input=await body(req);if(typeof input.closed!=='boolean')fail(400,'Choose an upload status.');checked(await db.from('events').update({closed:input.closed}).eq('id',ev.id));return json({ok:true});
   }
   if(parts[2]==='photos'&&parts[3]&&method==='DELETE'){
    const p=checked(await db.from('photos').select('*').eq('id',parts[3]).eq('event_id',ev.id).maybeSingle()) as PhotoRow|null;if(!p)fail(404,'Photo not found.');
    checked(await db.from('photos').update({status:'deleting'}).eq('id',p.id));
    const removed=await storage.remove([p.key]);if(removed.error){await db.from('photos').update({status:p.status}).eq('id',p.id);throw removed.error}
    checked(await db.from('photos').delete().eq('id',p.id));return json({ok:true});
   }
  }
  if(parts[0]==='albums'){
   if(!/^[0-9a-f]{64}$/i.test(parts[1]||''))fail(404,'This event link is invalid. Ask the organizer for a new QR code.');
   if(parts[2]==='photos'&&parts[3]&&!isUuid(parts[3]))fail(404,'Photo not found.');
   const ev=checked(await db.from('events').select('*').eq('token',parts[1]).maybeSingle()) as EventRow|null;if(!ev)fail(404,'This event link is invalid. Ask the organizer for a new QR code.');
   if(parts.length===2&&method==='GET'){
    const user=await currentUser(),offset=Math.max(0,Math.min(2000,parseInt(url.searchParams.get('offset')||'0')||0));
    const before=url.searchParams.get('before'),cursor=before?parsePhotoCursor(before):null;
    if(before&&!cursor)fail(400,'Invalid gallery cursor. Refresh the album and try again.');
    let query=db.from('photos').select('id,created').eq('event_id',ev.id).eq('status','ready').order('created',{ascending:false}).order('id',{ascending:false});
    if(cursor)query=query.or(photoCursorFilter(cursor));
    const list=checked(await query.range(cursor?0:offset,(cursor?0:offset)+40))||[];
    const counted=await db.from('photos').select('id',{count:'exact',head:true}).eq('event_id',ev.id).eq('status','ready');if(counted.error)throw counted.error;
    const page=list.slice(0,40);
    return json({event:{id:ev.id,name:ev.name,date:ev.date||'',closed:ev.closed,photoCount:counted.count||0,isOwner:user?.id===ev.owner},photos:page,hasMore:list.length>40,nextCursor:photoCursor(page.at(-1))});
   }
   if(parts[2]==='photos'&&parts[3]&&method==='GET'){
    const p=checked(await db.from('photos').select('*').eq('id',parts[3]).eq('event_id',ev.id).eq('status','ready').maybeSingle()) as PhotoRow|null;if(!p)fail(404,'Photo not found.');
    const extension=p.type==='image/jpeg'?'jpg':p.type==='image/png'?'png':'webp';
    const link=checked(await storage.createSignedUrl(p.key,60,{...(url.searchParams.has('download')?{download:`photogether-${p.id}.${extension}`}:{})}));if(!link)fail(502,'Could not open this photo.');
    return new Response(null,{status:307,headers:{Location:link.signedUrl,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
   }
   if(parts[2]==='photos'&&parts.length===3&&method==='POST'){
    const input=await body(req);if(!validPhotoInput(input))fail(400,'Use JPEG, PNG, or WebP, between 1 byte and 15 MB.');
    const p=row(checked(await db.rpc('reserve_photo',{p_event_id:ev.id,p_upload_id:input.uploadId,p_type:input.type,p_size:input.size})) as PhotoRow|PhotoRow[]);
    if(p.status==='ready')return json({id:p.id,ready:true});
    const stored=await storage.info(p.key);if(stored.data)return json({id:p.id,uploaded:true});
    if(stored.error&&String(stored.error.statusCode||stored.error.status)!=='404')throw stored.error;
    const signed=checked(await storage.createSignedUploadUrl(p.key,{upsert:false}));if(!signed)fail(502,'Could not start this upload.');
    return json({id:p.id,key:p.key,uploadToken:signed.token,bucket:PHOTO_BUCKET},201);
   }
   if(parts[2]==='photos'&&parts[3]&&parts[4]==='complete'&&method==='POST'){
    const input=await body(req);if(!isUuid(input.uploadId))fail(400,'Invalid upload.');
    const p=checked(await db.from('photos').select('*').eq('id',parts[3]).eq('event_id',ev.id).eq('upload_id',input.uploadId).maybeSingle()) as PhotoRow|null;
    if(!p||p.status==='deleting')fail(404,'Photo not found.');if(p.status==='ready')return json({id:p.id});
    const info=await storage.info(p.key);if(info.error||!info.data)fail(409,'The photo has not reached storage yet. Please retry.');
    let valid=info.data.size===p.size&&info.data.contentType===p.type;
    if(valid){
     const signed=checked(await storage.createSignedUrl(p.key,60));if(!signed)fail(502,'Could not verify this upload.');
     const prefix=await fetch(signed.signedUrl,{headers:{Range:'bytes=0-31'},cache:'no-store'});
     if(!prefix.ok||!prefix.body)fail(502,'Could not verify the uploaded photo. Please retry.');
     valid=imageType(await readImagePrefix(prefix.body))===p.type;
    }
    if(!valid){checked(await storage.remove([p.key]));checked(await db.from('photos').delete().eq('id',p.id).eq('status','pending'));fail(415,'The uploaded file is not a valid matching JPEG, PNG, or WebP photo.')}
    checked(await db.from('photos').update({status:'ready'}).eq('id',p.id).eq('status','pending'));return json({id:p.id});
   }
  }
  return json({error:'Not found.'},404);
 }catch(error){
  if(error instanceof HttpError)return json({error:error.message},error.status);
  const message=error instanceof Error?error.message:String((error as {message?:string})?.message||'');
  for(const [code,status,text] of [
   ['EVENT_LIMIT',400,'You can create up to 50 events.'],['UPLOAD_RATE_LIMIT',429,'This event is receiving many uploads. Wait a minute and retry.'],
   ['UPLOADS_CLOSED',403,'The organizer has closed new uploads.'],['ALBUM_FULL',409,'This album has reached its 2,000-photo limit.'],
   ['UPLOAD_MISMATCH',409,'Retry the same photo, or choose it again as a new upload.'],['PHOTO_DELETED',404,'This photo has been deleted.'],
  ] as const){if(message.includes(code))return json({error:text},status)}
  console.error('Photogether request failed:',message);
  return json({error:'Cloud request failed. Please retry. The organizer can check storage capacity and server configuration.'},500);
 }
}
export const GET=route,POST=route,PATCH=route,DELETE=route;
