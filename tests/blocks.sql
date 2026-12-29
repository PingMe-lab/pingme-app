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
-- MIGRATION
grant insert(sender_pin,receiver_pin,body) on public.pingme_inbox to authenticated;
set local role authenticated;
set local test.active='true';
set local test.uid='00000000-0000-0000-0000-000000000001';
select public.pingme_blocks('block','{"peer":"b"}');
reset role;
update public.pingme_accounts set contact_pin='444444' where pin='b';
set local role authenticated;
do $$
begin
 assert public.pingme_blocks('list','{}')->0->>'number'='444444';
 begin
 insert into public.pingme_inbox(sender_pin,receiver_pin,body) values('a','b','message');
 raise exception 'outbound allowed';
 exception when sqlstate 'PM403' then null; end;
end $$;
set local test.uid='00000000-0000-0000-0000-000000000002';
select public.pingme_blocks('unblock','{"peer":"a"}');
do $$
begin
 assert public.pingme_blocks('list','{}')='[]'::jsonb;
 begin
 insert into public.pingme_inbox(sender_pin,receiver_pin,body) values('b','a','__CALL_SIGNAL__');
 raise exception 'inbound allowed';
 exception when sqlstate 'PM403' then null; end;
end $$;
insert into public.pingme_inbox(sender_pin,receiver_pin) values('b','c');
set local test.uid='00000000-0000-0000-0000-000000000001';
select public.pingme_blocks('unblock','{"peer":"b"}');
insert into public.pingme_inbox(sender_pin,receiver_pin) values('a','b');
rollback;
