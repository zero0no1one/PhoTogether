-- Apply once in your own Supabase SQL editor (or with supabase db push).
create table public.events (
 id uuid primary key default gen_random_uuid(),
 owner uuid not null references auth.users(id) on delete cascade,
 token text not null unique check (length(token)=64),
 name text not null check (length(trim(name)) between 1 and 100),
 date date,
 closed boolean not null default false,
 created bigint not null default (extract(epoch from now())*1000)::bigint
);
create index events_owner_created on public.events(owner,created desc);
create table public.photos (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.events(id) on delete cascade,
 upload_id uuid not null,
 key text not null unique,
 type text not null check (type in ('image/jpeg','image/png','image/webp')),
 size integer not null check (size between 1 and 15728640),
 status text not null default 'pending' check (status in ('pending','ready','deleting')),
 created bigint not null default (extract(epoch from now())*1000)::bigint,
 unique(event_id,upload_id)
);
create index photos_gallery on public.photos(event_id,status,created desc,id desc);
create table public.upload_rates (key text primary key, count integer not null, expires bigint not null);

-- No browser is allowed to enumerate the tables or bypass event invite links.
alter table public.events enable row level security;
alter table public.photos enable row level security;
alter table public.upload_rates enable row level security;
revoke all on public.events,public.photos,public.upload_rates from anon,authenticated;
grant all on public.events,public.photos,public.upload_rates to service_role;

-- Lock one organizer to make the 50-event cap atomic.
create function public.create_photo_event(p_owner uuid,p_name text,p_date date,p_token text)
returns public.events language plpgsql security definer set search_path='' as $$
declare result public.events;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,0));
 if (select count(*) from public.events where owner=p_owner)>=50 then raise exception 'EVENT_LIMIT'; end if;
 insert into public.events(owner,name,date,token) values(p_owner,p_name,p_date,p_token) returning * into result;
 return result;
end $$;

-- A row lock keeps album capacity, close-upload behavior, and retry deduplication atomic.
create function public.reserve_photo(p_event_id uuid,p_upload_id uuid,p_type text,p_size integer)
returns public.photos language plpgsql security definer set search_path='' as $$
declare ev public.events; result public.photos; rate_key text; rate_count integer; clock_ms bigint;
begin
 select * into ev from public.events where id=p_event_id for update;
 if not found then raise exception 'EVENT_NOT_FOUND'; end if;
 clock_ms:=(extract(epoch from now())*1000)::bigint;
 rate_key:=p_event_id::text||':'||(clock_ms/60000)::text;
 insert into public.upload_rates(key,count,expires) values(rate_key,1,clock_ms+120000)
 on conflict(key) do update set count=public.upload_rates.count+1 returning count into rate_count;
 if rate_count>300 then raise exception 'UPLOAD_RATE_LIMIT'; end if;
 delete from public.upload_rates where expires<clock_ms;
 select * into result from public.photos where event_id=p_event_id and upload_id=p_upload_id;
 if found then
  if result.type<>p_type or result.size<>p_size then raise exception 'UPLOAD_MISMATCH'; end if;
  if result.status='deleting' then raise exception 'PHOTO_DELETED'; end if;
  return result;
 end if;
 if ev.closed then raise exception 'UPLOADS_CLOSED'; end if;
 if (select count(*) from public.photos where event_id=p_event_id)>=2000 then raise exception 'ALBUM_FULL'; end if;
 insert into public.photos(event_id,upload_id,key,type,size)
 values(p_event_id,p_upload_id,p_event_id::text||'/'||p_upload_id::text,p_type,p_size)
 returning * into result;
 return result;
end $$;
revoke execute on function public.create_photo_event(uuid,text,date,text) from public,anon,authenticated;
revoke execute on function public.reserve_photo(uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.create_photo_event(uuid,text,date,text) to service_role;
grant execute on function public.reserve_photo(uuid,uuid,text,integer) to service_role;

-- Private objects. Only the server issues short-lived download URLs and scoped upload tokens.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('event-photos','event-photos',false,15728640,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
