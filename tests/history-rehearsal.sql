-- Isolated PostgreSQL rehearsal. Fail on name collision; never overwrite a database.
\connect postgres
create database pm_rehearsal template pm_disposable;
create database pm_restored;
\connect pm_rehearsal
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

\i supabase/migrations/20261223170000_information_desk.sql
begin;
create function pg_temp.check_result(ok boolean,label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'Mismatch %',label; end if; raise notice 'PASS %',label; end$$;
create function pg_temp.actor(n int) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims',json_build_object('sub',md5('actor'||n)::uuid,'email',n||'@example.invalid','session_id',md5('sid'||n)::uuid,'role','authenticated')::text,true);end$$;
insert into auth.users(id,email,email_confirmed_at) select md5('actor'||n)::uuid,n||'@example.invalid',now() from generate_series(1,5) n;
insert into auth.sessions(id,user_id) select md5('sid'||n)::uuid,md5('actor'||n)::uuid from generate_series(1,5) n;
set local role authenticated;
do $$declare p text;begin
for n in 1..5 loop
 perform pg_temp.actor(n);
 insert into public.pingme_accounts(owner_id) values(auth.uid()) returning pin into p;
 perform set_config('fixture.p'||n,p,true);
 perform pg_temp.check_result(public.pingme_activate(false),'activate '||n);
 perform public.pingme_chat('subscribe',jsonb_build_object('sealed',repeat(n::text,48)));
end loop;
end$$;
reset role;


do $$ declare
 pins text[]; n int; g uuid; a text; obj text; total int; files int; encrypted int; authors int;
begin
 select array_agg(current_setting('fixture.p'||i) order by i) into pins from generate_series(1,5) i;
 for n in 1..2 loop
   total:=case n when 1 then 20 else 14 end;
   files:=n; encrypted:=case n when 1 then 12 else 5 end;
   authors:=case n when 1 then 4 else 3 end;
   insert into pingme_private.rooms(title,creator,members,admins,rev)
    values('Sample '||n,pins[1],pins[1:(case n when 1 then 5 else 3 end)],array[pins[1]],total+1) returning id into g;
   for i in 1..total loop
     a:=pins[1+((i-1)%authors)]; obj:=a||'/'||g||'/'||gen_random_uuid();
     if i<=files or (n=1 and i>total-2) then
      insert into storage.objects values('pingme-files',obj,convert_to('test-file-'||n||'-'||i,'UTF8'));
     end if;
     -- Labels stand in for opaque encrypted content. No keys or messages from production.
     insert into pingme_private.posts(room,author,body,attachment,rev)
       values(g,a,case when i>total-encrypted then 'P22.{"fixture":'||i||'}' else 'sample '||i end,
       case when i<=files then jsonb_build_object('path',obj) end,i+1);
   end loop;
 end loop;
end $$;
commit;
-- Store expectations only in this session. The restored database must match the original.
select md5(jsonb_agg(p order by p.id)::text) as posts_before from pingme_private.posts p \gset
select md5(jsonb_agg(g order by g.id)::text) as rooms_before from pingme_private.rooms g \gset
select md5(jsonb_agg(o order by o.name)::text) as objects_before from storage.objects o \gset
select md5(pg_get_functiondef('pingme_private.chat(text,jsonb)'::regprocedure)) as chat_before \gset
\! bash -o pipefail -c 'pg_dump -Fc pm_rehearsal | pg_restore --exit-on-error --single-transaction -d pm_restored'

-- The same guard as the candidate migration must refuse an unapproved run.
\set guard_ok `psql -X -q -1 -v ON_ERROR_STOP=1 -d pm_rehearsal -f supabase/migrations/20261223180000_group_audience.sql 2>&1 | grep -q 'Existing group history requires a reviewed migration' && echo true || echo false`
\if :guard_ok
 \echo PASS12 populated database blocked
\else
 do $$ begin raise exception 'History guard missing'; end $$;
\endif
begin;
set local pingme.rehearsal='on';
\i supabase/migrations/20261223180000_group_audience.sql
select pg_temp.check_result((select count(*)=34 and count(*) filter(where body like 'P22.%')=17
 and count(object_key)=3 and bool_and(audience=array[author]) from pingme_private.posts),'PASS12 34 rows, 17 opaque fixtures, 3 bindings, author only');
select pg_temp.check_result((select md5(jsonb_agg((to_jsonb(p)-'audience'-'object_key') order by p.id)::text) from pingme_private.posts p)=:'posts_before','PASS12 all original columns intact');
select pg_temp.check_result((select count(*)=5 and count(*) filter(where disposition='hold_unlinked')=2 from pingme_private.group_object_review),'PASS12 5 objects, 2 held');
savepoint grant_test;
do $$ declare p record; r text;
begin
 select * into strict p from pingme_private.posts where attachment is not null order by id limit 1;
 select members[2] into r from pingme_private.rooms where id=p.room;
 perform pg_temp.check_result(pingme_private.restore_group_reader(p.room,p.id,p.rev,r),'PASS12 controlled read grant');
end $$;
set local role authenticated;
select pg_temp.actor(2);
select pg_temp.check_result((select count(*) from storage.objects)=2,'PASS12 reader sees two fixture objects');
reset role;
rollback to grant_test;
set local role authenticated;
select pg_temp.actor(2);
select pg_temp.check_result((select count(*) from storage.objects)=1,'PASS12 grant reversed, only own attachment remains');
reset role;
rollback;
select pg_temp.check_result((select md5(jsonb_agg(p order by p.id)::text) from pingme_private.posts p)=:'posts_before' and
 (select md5(jsonb_agg(g order by g.id)::text) from pingme_private.rooms g)=:'rooms_before' and
 (select md5(jsonb_agg(o order by o.name)::text) from storage.objects o)=:'objects_before'
 and md5(pg_get_functiondef('pingme_private.chat(text,jsonb)'::regprocedure))=:'chat_before'
 and to_regclass('pingme_private.legacy_group_posts') is null,'PASS12 migration rollback rows, rooms, objects, function');
\connect pm_restored
select (select md5(jsonb_agg(p order by p.id)::text) from pingme_private.posts p)=:'posts_before' and
 (select md5(jsonb_agg(g order by g.id)::text) from pingme_private.rooms g)=:'rooms_before' and
 (select md5(jsonb_agg(o order by o.name)::text) from storage.objects o)=:'objects_before'
 and md5(pg_get_functiondef('pingme_private.chat(text,jsonb)'::regprocedure))=:'chat_before'
 and (select count(*) from auth.users)=5 and (select count(*) from pingme_private.posts)=34 as match \gset
\if :match
 \echo PASS12 pg_dump restore into independent database verified
\else
 do $$ begin raise exception 'Restore mismatch'; end $$;
\endif
\connect pm_disposable
