import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('Postgres migration enforces private data, retry identity, capacity, closure, and owner event limits',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
   create schema auth;create table auth.users(id uuid primary key);
   create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
  await db.exec(await readFile(new URL('../supabase/migrations/001_photogether.sql',import.meta.url),'utf8'));
  const owner=crypto.randomUUID();await db.query('insert into auth.users(id) values($1)',[owner]);
  const create=async(name,token=crypto.randomUUID().replaceAll('-','').repeat(2))=>(await db.query('select * from public.create_photo_event($1,$2,null,$3)',[owner,name,token])).rows[0];
  const event=await create('Test event');
  const reserve=async(id=crypto.randomUUID(),eventId=event.id)=>(await db.query("select * from public.reserve_photo($1,$2,'image/png',100)",[eventId,id])).rows[0];
  const upload=crypto.randomUUID(),photo=await reserve(upload);assert.equal(photo.status,'pending');assert.equal((await reserve(upload)).id,photo.id);
  await assert.rejects(db.query("select public.reserve_photo($1,$2,'image/jpeg',101)",[event.id,upload]),/UPLOAD_MISMATCH/);
  await db.query('update public.events set closed=true where id=$1',[event.id]);
  await assert.rejects(reserve(),/UPLOADS_CLOSED/);
  assert.equal((await reserve(upload)).id,photo.id,'An in-flight upload can resume after closure.');
  const other=await create('Other event');const otherPhoto=await reserve(upload,other.id);assert.notEqual(otherPhoto.id,photo.id);
  await db.query('update public.events set closed=false where id=$1',[event.id]);
  await db.query(`insert into public.photos(event_id,upload_id,key,type,size,status)
   select $1,gen_random_uuid(),'fixture/'||n::text,'image/png',100,'ready' from generate_series(1,1999) n`,[event.id]);
  await assert.rejects(reserve(),/ALBUM_FULL/);assert.equal((await reserve(upload)).id,photo.id);
  await db.query('delete from public.photos where id=$1',[photo.id]);await reserve();
  for(let n=2;n<50;n++)await create('Event '+n);
  await assert.rejects(create('Too many events'),/EVENT_LIMIT/);
  for(const role of ['anon','authenticated']){
   await db.exec('set role '+role);
   await assert.rejects(db.query('select * from public.events'),/permission denied/);
   await assert.rejects(db.query('select * from public.photos'),/permission denied/);
   await assert.rejects(db.query("select public.reserve_photo($1,$2,'image/png',100)",[event.id,crypto.randomUUID()]),/permission denied/);
   await db.exec('reset role');
  }
  const bucket=(await db.query("select * from storage.buckets where id='event-photos'")).rows[0];assert.equal(bucket.public,false);assert.equal(Number(bucket.file_size_limit),15728640);
 }finally{await db.close()}
});

test('upload rate limit survives separate committed requests',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
  await db.exec(await readFile(new URL('../supabase/migrations/001_photogether.sql',import.meta.url),'utf8'));
  const owner=crypto.randomUUID(),event=crypto.randomUUID();await db.query('insert into auth.users values($1)',[owner]);await db.query("insert into public.events(id,owner,token,name) values($1,$2,repeat('a',64),'Rate test')",[event,owner]);
  // Fill both possible minute windows to avoid a wall-clock boundary flake.
  await db.query(`insert into public.upload_rates(key,count,expires) select $1::text||':'||(((extract(epoch from now())*1000)::bigint/60000)+n)::text,300,9999999999999 from generate_series(0,1) n`,[event]);
  await assert.rejects(db.query("select public.reserve_photo($1,$2,'image/png',100)",[event,crypto.randomUUID()]),/UPLOAD_RATE_LIMIT/);
  assert.equal((await db.query('select count(*)::int n from public.photos')).rows[0].n,0);
 }finally{await db.close()}
});
