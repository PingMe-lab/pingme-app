-- For an empty local GitHub Actions PostgreSQL service only. No real accounts.
do $$begin if current_database()<>'pm_disposable' then raise exception 'Local test only'; end if; end$$;
create role authenticated nologin;
create role anon nologin;
create schema auth;
create schema storage;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,is_anonymous boolean default false);
create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default clock_timestamp());
create function auth.jwt() returns jsonb language sql stable as $$select current_setting('request.jwt.claims',true)::jsonb$$;
create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);
create table storage.objects(bucket_id text,name text,fixture bytea,primary key(bucket_id,name));
alter table storage.objects enable row level security;
grant usage on schema storage,auth to anon,authenticated;
grant select,insert on storage.objects to authenticated;

-- Rehearse in a rollback-only transaction before the regular empty database run.
begin;
\i supabase/migrations/20261220131246_verified_inbox.sql
\i supabase/migrations/20261220180000_device_identity.sql
\i supabase/migrations/20261220183000_pingme_files.sql
\i supabase/migrations/20261220192000_conversations.sql
\i supabase/migrations/20261221001500_store.sql
\i supabase/migrations/20261221012500_ad_receipt.sql
\i supabase/migrations/20261221023000_stories_and_numbers.sql
\i supabase/migrations/20261221034500_account_help.sql
\i supabase/migrations/20261221060000_secure_threads.sql
\i supabase/migrations/20261221074500_random_contacts.sql
\i supabase/migrations/20261221090000_registration_support.sql
\i supabase/migrations/20261221120000_background_alerts.sql
\i supabase/migrations/20261222033000_key_renewal.sql
\i supabase/migrations/20261222090000_sent_history.sql
\i supabase/migrations/20261223010000_channels_and_portable_backup.sql
\i supabase/migrations/20261223020000_active_device_transfer.sql
\i supabase/migrations/20261223060000_pin_launch_and_information.sql
\i supabase/migrations/20261223153000_product_gallery.sql
\i supabase/migrations/20261223160000_edit_product.sql
create function pg_temp.check_result(ok boolean,label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'Mismatch %',label; end if; raise notice 'PASS %',label; end$$;
create function pg_temp.actor(n int) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims',json_build_object('sub',md5('actor'||n)::uuid,'email',n||'@example.invalid','session_id',md5('sid'||n)::uuid,'role','authenticated')::text,true);end$$;
insert into auth.users(id,email,email_confirmed_at) select md5('actor'||n)::uuid,n||'@example.invalid',now() from generate_series(1,3) n;
insert into auth.sessions(id,user_id) select md5('sid'||n)::uuid,md5('actor'||n)::uuid from generate_series(1,3) n;
set local role authenticated;
do $$declare p text;begin
for n in 1..3 loop
 perform pg_temp.actor(n);
 insert into public.pingme_accounts(owner_id) values(auth.uid()) returning pin into p;
 perform set_config('fixture.p'||n,p,true);
 perform pg_temp.check_result(public.pingme_activate(false),'activate '||n);
 perform public.pingme_chat('subscribe',jsonb_build_object('sealed',repeat(n::text,48)));
end loop;
end$$;
reset role;

set local role authenticated;
do $$ declare g uuid; path text; a text:=current_setting('fixture.p1'); b text:=current_setting('fixture.p2'); c text:=current_setting('fixture.p3');
begin
 perform pg_temp.actor(1);
 g:=public.pingme_chat('create',jsonb_build_object('text','Legacy','members',array[b]))#>>'{}';
 perform set_config('fixture.room',g::text,true);
 path:=a||'/'||g||'/'||gen_random_uuid();
 insert into storage.objects values('pingme-files',path,convert_to('sample','UTF8'));
 perform public.pingme_chat('post',jsonb_build_object('room',g,'text','Historical','attachment',jsonb_build_object('path',path)));
 perform public.pingme_chat('post',jsonb_build_object('room',g,'text','Unverified'));
 perform public.pingme_chat('post',jsonb_build_object('room',g,'text','[Pesan dihapus]'));
 perform public.pingme_chat('add',jsonb_build_object('room',g,'peer',c));
end $$;
reset role;
set local pingme.rehearsal='on';
create temp table originals as select * from pingme_private.posts;
\i supabase/migrations/20261223180000_group_audience.sql
select pg_temp.check_result((select count(*)=3 from originals) and not exists(
 select from originals o full join pingme_private.posts p using(id)
 where to_jsonb(o) is distinct from (to_jsonb(p)-'audience'-'object_key')),'legacy rows unchanged');
select pg_temp.check_result(not has_function_privilege('authenticated','pingme_private.restore_group_reader(uuid,bigint,bigint,text)','execute'),'no client restoration');
set local role authenticated;
select pg_temp.actor(1);
select pg_temp.check_result(jsonb_array_length(public.pingme_chat('sync','{}')->0->'posts')=3 and exists(select from storage.objects),'author retains history and file');
select pg_temp.actor(2);
select pg_temp.check_result(jsonb_array_length(public.pingme_chat('sync','{}')->0->'posts')=0 and not exists(select from storage.objects),'unknown history withheld');
reset role;
do $$ declare m record; b text:=current_setting('fixture.p2');
begin
 select * into strict m from originals where body='Historical';
 perform pg_temp.check_result(not pingme_private.restore_group_reader(m.room,m.id,m.rev+1,b),'wrong revision rejected');
 perform pg_temp.check_result(pingme_private.restore_group_reader(m.room,m.id,m.rev,b),'verified recipient restored');
 perform pg_temp.check_result(not pingme_private.restore_group_reader(m.room,m.id,m.rev,b),'repeat approval ignored');
end $$;
set local role authenticated;
select pg_temp.actor(2);
select pg_temp.check_result(jsonb_array_length(public.pingme_chat('sync',jsonb_build_object(current_setting('fixture.room'),5))->0->'posts')=1 and exists(select from storage.objects),'incremental restore with file');
select pg_temp.actor(3);
select pg_temp.check_result(jsonb_array_length(public.pingme_chat('sync','{}')->0->'posts')=0 and not exists(select from storage.objects),'late member excluded');
rollback;

\i tests/history-rehearsal.sql
