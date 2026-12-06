import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {isUuid,photoCursor,parsePhotoCursor,photoCursorFilter} from '../lib/album-pagination.mjs';

test('gallery identifiers and cursors reject malformed values before database access',()=>{
 const id=crypto.randomUUID();assert.equal(isUuid(id),true);
 for(const input of ['-'.repeat(36),'a'.repeat(36),'bad',null])assert.equal(isUuid(input),false);
 assert.deepEqual(parsePhotoCursor(photoCursor({created:123,id})),{created:123,id});
 for(const input of [`NaN:${id}`,`-1:${id}`,`9007199254740992:${id}`,`123:${id}:extra`,'123:bad',`123:${id}),status.eq.ready`,null])assert.equal(parsePhotoCursor(input),null);
 assert.equal(photoCursorFilter({created:123,id}),`created.lt.123,and(created.eq.123,id.lt.${id})`);
});

test('deleting earlier photos does not make the next gallery page skip unseen photos',async()=>{
 const db=new PGlite();
 try{
  await db.exec('create table photos(id uuid primary key,created bigint not null)');
  const rows=Array.from({length:85},(_,i)=>({id:crypto.randomUUID(),created:1000+i}));
  for(const p of rows)await db.query('insert into photos values($1,$2)',[p.id,p.created]);
  const first=(await db.query('select * from photos order by created desc,id desc limit 40')).rows;
  const cursor=parsePhotoCursor(photoCursor(first.at(-1)));
  await db.query('delete from photos where id=$1',[first[0].id]);
  const second=(await db.query('select * from photos where created<$1 or (created=$1 and id<$2) order by created desc,id desc limit 40',[cursor.created,cursor.id])).rows;
  const expected=rows.slice().sort((a,b)=>b.created-a.created).slice(40,80).map(p=>p.id);
  assert.deepEqual(second.map(p=>p.id),expected);
  const oldOffset=(await db.query('select * from photos order by created desc,id desc limit 40 offset 40')).rows;
  assert.notEqual(oldOffset[0].id,expected[0],'The previous offset algorithm skipped a photo after deletion.');
  // New arrivals above the cursor also do not shift the next page.
  await db.query('insert into photos values($1,2000)',[crypto.randomUUID()]);
  const afterInsert=(await db.query('select * from photos where created<$1 or (created=$1 and id<$2) order by created desc,id desc limit 40',[cursor.created,cursor.id])).rows;
  assert.deepEqual(afterInsert.map(p=>p.id),expected);
 }finally{await db.close()}
});

test('photos with identical timestamps can be paged without duplicates',async()=>{
 const db=new PGlite();
 try{
  await db.exec('create table photos(id uuid primary key,created bigint not null)');
  const ids=Array.from({length:45},()=>crypto.randomUUID()).sort().reverse();
  for(const id of ids)await db.query('insert into photos values($1,123)',[id]);
  const cursor=parsePhotoCursor(photoCursor({created:123,id:ids[39]}));
  const next=(await db.query('select id from photos where created<$1 or (created=$1 and id<$2) order by created desc,id desc',[cursor.created,cursor.id])).rows;
  assert.deepEqual(next.map(p=>p.id),ids.slice(40));
 }finally{await db.close()}
});
