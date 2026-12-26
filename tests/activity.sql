begin;
create role anon;
create role authenticated;
create schema auth;
create schema pingme_private;
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function pingme_private.is_current() returns boolean language sql as $$select current_setting('test.active')::boolean$$;
create table public.pingme_accounts(owner_id uuid primary key,pin text unique,contact_pin text);
create table pingme_private.store_admins(owner_id uuid);
create table pingme_private.number_orders(buyer uuid,old_code text,code text,decided timestamptz,stage text);
create table pingme_private.stories(id uuid primary key,author text,sent timestamptz);
create table pingme_private.rooms(id uuid primary key,members text[]);
create table pingme_private.posts(id bigint primary key,room uuid,author text,body text,rev bigint,edited bool);
create function pingme_private.story(op text,data jsonb) returns jsonb language sql as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'pin',author)),'[]') from pingme_private.stories
 where auth.uid()::text like '%2' and sent>now()-interval '24 hours'
$$;
grant usage on schema pingme_private to authenticated;
\i supabase/migrations/20261226004000_activity.sql
insert into public.pingme_accounts select ('00000000-0000-0000-0000-00000000000'||i)::uuid,'P'||i,'22222'||i from generate_series(1,3) i;
insert into pingme_private.store_admins select owner_id from public.pingme_accounts where pin='P1';
insert into pingme_private.number_orders select owner_id,'111111',contact_pin,now(),'approved' from public.pingme_accounts;
insert into pingme_private.number_orders select owner_id,'555555','666666',now(),'pending' from public.pingme_accounts;
insert into pingme_private.stories values('11111111-1111-1111-1111-111111111111','P1',now());
insert into pingme_private.rooms values('22222222-2222-2222-2222-222222222222',array['P1','P2']);
insert into pingme_private.posts values(1,'22222222-2222-2222-2222-222222222222','P1','sample',7,false);
set local test.active='true';
set local test.uid='00000000-0000-0000-0000-000000000002';
set local role authenticated;
do $$
declare s jsonb:='{"id":"11111111-1111-1111-1111-111111111111"}';g jsonb:='{"room":"22222222-2222-2222-2222-222222222222","id":1,"posts":[{"id":1,"rev":7}]}';
begin
 assert not has_function_privilege('anon','public.pingme_activity(text,jsonb)','execute');
 assert not has_table_privilege('authenticated','pingme_private.post_views','select');
 assert jsonb_array_length(public.pingme_activity('history','{}'))=1;
 perform public.pingme_activity('view_story',s);perform public.pingme_activity('view_story',s);
 perform public.pingme_activity('view_posts',g);perform public.pingme_activity('view_posts',g);
 begin perform public.pingme_activity('story_readers',s);assert false;exception when raise_exception then assert sqlerrm='Unavailable';end;
 begin perform public.pingme_activity('post_readers',g);assert false;exception when raise_exception then assert sqlerrm='Unavailable';end;
 perform set_config('test.uid','00000000-0000-0000-0000-000000000003',true);
 perform public.pingme_activity('view_story',s);
 begin perform public.pingme_activity('view_posts',g);assert false;exception when raise_exception then assert sqlerrm='Unavailable';end;
 perform set_config('test.uid','00000000-0000-0000-0000-000000000001',true);
 assert jsonb_array_length(public.pingme_activity('history','{}'))=3;
 assert jsonb_array_length(public.pingme_activity('story_readers',s))=1;
 assert public.pingme_activity('story_readers',s)->0->>'pin'='P2';
 assert jsonb_array_length(public.pingme_activity('post_readers',g))=1;
 perform set_config('test.active','false',true);
 begin perform public.pingme_activity('history','{}');assert false;exception when raise_exception then assert sqlerrm='Inactive';end;
end $$;
reset role;
update pingme_private.posts set rev=8,edited=true;
update pingme_private.stories set sent=now()-interval '26 hours';
set local test.active='true';
do $$ begin
 assert public.pingme_activity('post_readers','{"room":"22222222-2222-2222-2222-222222222222","id":1}')='[]'::jsonb;
 begin perform public.pingme_activity('story_readers','{"id":"11111111-1111-1111-1111-111111111111"}');assert false;exception when raise_exception then assert sqlerrm='Unavailable';end;
end $$;
rollback;
