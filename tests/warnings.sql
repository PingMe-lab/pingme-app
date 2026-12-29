begin;
create role anon;
create role authenticated;
create schema auth;
create schema pingme_private;
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function pingme_private.is_current() returns boolean language sql as $$select current_setting('test.active')::boolean$$;
create table public.pingme_accounts(owner_id uuid primary key,pin text unique,contact_pin text);
grant usage on schema pingme_private to authenticated;
create table public.pingme_inbox(sender_pin text,receiver_pin text,ad_order_id uuid,number_order_id uuid,body text);
insert into public.pingme_accounts values
('00000000-0000-0000-0000-000000000001','a','111111'),
('00000000-0000-0000-0000-000000000002','b','222222'),
('00000000-0000-0000-0000-000000000003','c','333333');
alter table public.pingme_inbox add column id bigint,add column text text;
insert into public.pingme_inbox(sender_pin,receiver_pin,id,text) values('b','a',12,'sample');
create table pingme_private.posts(id bigint,author text,room uuid);
create table pingme_private.rooms(id uuid,members text[]);
create table pingme_private.desk_tickets(id uuid primary key default gen_random_uuid(), reporter uuid,body text,answered timestamptz);
create table pingme_private.info_desk(owner_id uuid);
create table pingme_private.store_admins(owner_id uuid);
insert into pingme_private.info_desk select owner_id from public.pingme_accounts where pin='c';
create function pingme_private.desk(op text,data jsonb) returns jsonb language plpgsql as $$
begin
 insert into pingme_private.desk_tickets(reporter,body) values(auth.uid(),data->>'body');
 return 'true';
end $$;
-- MIGRATION
set local role authenticated;
set local test.active='true';
set local test.uid='00000000-0000-0000-0000-000000000001';
select public.pingme_warnings('report','{"body":"secret","peer":"b","kind":"dm","message":12}');
reset role;
select set_config('test.ticket',(select id::text from pingme_private.desk_tickets),true);
set local role authenticated;
do $$
declare d jsonb:=jsonb_build_object('ticket',current_setting('test.ticket'),'reason','spam','number','222222');
begin
 begin
  perform public.pingme_warnings('issue',d);
  assert false;
 exception when raise_exception then assert sqlerrm='Forbidden';end;
 perform set_config('test.uid','00000000-0000-0000-0000-000000000003',true);
 assert public.pingme_warnings('check',d)->>'number'='222222';
 begin
  perform public.pingme_warnings('issue',d||'{"number":"999999"}'::jsonb);
  assert false;
 exception when raise_exception then assert sqlerrm='Check case';end;
 perform public.pingme_warnings('issue',d);
 begin
  perform public.pingme_warnings('issue',d);
  assert false;
 exception when raise_exception then assert sqlerrm='Check case';end;
 assert public.pingme_warnings('mine','{}')='[]'::jsonb;
 perform set_config('test.uid','00000000-0000-0000-0000-000000000002',true);
 assert public.pingme_warnings('count','{}')='1'::jsonb;
 assert public.pingme_warnings('mine','{}')::text not like '%secret%';
 perform public.pingme_warnings('appeal',d||'{"body":"review"}'::jsonb);
 assert public.pingme_warnings('count','{}')='0'::jsonb;
 perform set_config('test.uid','00000000-0000-0000-0000-000000000003',true);
 assert public.pingme_warnings('reviews','{}')->0->>'appeal'='review';
 perform public.pingme_warnings('review',d||'{"decision":"withdraw"}'::jsonb);
 perform set_config('test.uid','00000000-0000-0000-0000-000000000002',true);
 assert public.pingme_warnings('mine','{}')->0->>'decision'='withdraw';
 perform public.pingme_warnings('seen',d);
end $$;
rollback;
