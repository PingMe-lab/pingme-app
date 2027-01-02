begin;
create role anon;
create role authenticated;
create schema pingme_private;
create schema storage;
create schema auth;
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function pingme_private.is_current() returns boolean language sql as $$select true$$;
create table public.pingme_accounts(owner_id uuid,pin text primary key,contact_pin text);
create table public.pingme_inbox(id bigint,sender_pin text);
create table storage.objects(bucket_id text,name text,created_at timestamptz default clock_timestamp());
alter table storage.objects enable row level security;
grant usage on schema storage,pingme_private to authenticated;
grant select on storage.objects to authenticated;
-- ORIGINAL
insert into public.pingme_accounts select ('00000000-0000-0000-0000-00000000000'||i)::uuid,'PM-'||repeat(i::text,12),i::text from generate_series(1,3) i;
select set_config('test.uid','00000000-0000-0000-0000-000000000001',true);
select set_config('test.room', public.pingme_chat('create','{"text":"Room","members":["PM-222222222222"]}')#>>'{}',true);
create function public.act(op text,args jsonb default '{}') returns jsonb language sql as $$
  select public.pingme_chat(op,args||jsonb_build_object('room',current_setting('test.room')))
$$;
select public.act('post','{"text":"before"}');
insert into storage.objects(bucket_id,name) values('pingme-files','PM-111111111111/'||current_setting('test.room')||'/'||gen_random_uuid());
-- MIGRATION
set local role authenticated;
do $$
declare
  c jsonb:='{"peer":"PM-333333333333"}';
  r jsonb;
begin
  assert not has_table_privilege('authenticated','pingme_private.room_joins','select');
  perform public.act('add',c);
  perform public.act('edit','{"id":1,"text":"changed after joining"}');
  perform public.act('post','{"text":"after"}');
  perform public.act('add',c);
  r:=public.pingme_chat('sync','{}')->0;
  assert jsonb_array_length(r->'posts')=2 and r->>'quote_after'='1';
  assert (select count(*) from storage.objects)=1;
  perform set_config('test.uid','00000000-0000-0000-0000-000000000003',true);
  r:=public.pingme_chat('sync','{}')->0;
  assert r->>'after_post'='1' and jsonb_array_length(r->'posts')=1 and r#>>'{posts,0,body}'='after';
  assert (select count(*) from storage.objects)=0;
  begin
    perform public.act('delete','{"id":1}');
    raise exception 'Old message reachable';
  exception when no_data_found then null;
  end;
  perform public.act('post','{"text":"first membership"}');
end $$;
reset role;
insert into storage.objects(bucket_id,name) values('pingme-files','PM-333333333333/'||current_setting('test.room')||'/'||gen_random_uuid());
create policy uploader on storage.objects for select to authenticated using(name like 'PM-333333333333/%');
set local role authenticated;
do $$
declare c jsonb:='{"peer":"PM-333333333333"}'; r jsonb;
begin
  assert (select count(*) from storage.objects)=1;
  perform set_config('test.uid','00000000-0000-0000-0000-000000000001',true);
  perform public.act('remove',c);
  perform public.act('post','{"text":"while away"}');
  perform set_config('test.uid','00000000-0000-0000-0000-000000000003',true);
  assert public.pingme_chat('sync','{}')='[]'::jsonb;
  perform set_config('test.uid','00000000-0000-0000-0000-000000000001',true);
  perform public.act('add',c);
  perform public.act('post','{"text":"welcome back"}');
  perform set_config('test.uid','00000000-0000-0000-0000-000000000003',true);
  r:=public.pingme_chat('sync',jsonb_build_object(current_setting('test.room'),3))->0;
  assert r->>'after_post'='4' and jsonb_array_length(r->'posts')=1 and r#>>'{posts,0,body}'='welcome back';
  assert (select count(*) from storage.objects)=0;
  perform set_config('test.uid','00000000-0000-0000-0000-000000000002',true);
  assert jsonb_array_length(public.pingme_chat('sync','{}')->0->'posts')=5;
end $$;
rollback;
