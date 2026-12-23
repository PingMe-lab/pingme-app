-- Redemptions survive account deletion. The allocation lock also serializes normal PIN assignments.
create table pingme_private.pin_launch(
 buyer uuid primary key, token integer unique not null check(token between 1 and 100), claimed timestamptz not null default now()
);
alter table pingme_private.pin_launch enable row level security;
revoke all on pingme_private.pin_launch from public,anon,authenticated;
create table pingme_private.info_desk(
 alias text primary key check(alias='PingMe'), owner_id uuid unique not null references public.pingme_accounts(owner_id) on delete cascade
);
alter table pingme_private.info_desk enable row level security;
revoke all on pingme_private.info_desk from public,anon,authenticated;
create or replace function pingme_private.find_contact(code text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('pin',a.pin,'contact_pin',a.contact_pin,'alias',d.alias)
 from public.pingme_accounts a left join pingme_private.info_desk d on a.owner_id=d.owner_id
 where (a.contact_pin=code or a.pin=code or lower(d.alias)=lower(btrim(code))) and pingme_private.is_current()
$$;
create or replace function pingme_private.pretty(op text,data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); manager boolean; mine public.pingme_accounts%rowtype; addr text; bank text; item pingme_private.number_orders%rowtype;
 candidate text:=btrim(data->>'code'); result jsonb; used integer; redeemed boolean;
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive';end if;
 select exists(select from pingme_private.store_admins where owner_id=me) into manager;
 if op in ('claim','reserve','send','cancel','approve','reject') then
  perform pg_advisory_xact_lock(711216);
  update pingme_private.number_orders set stage='expired' where stage='reserved' and deadline<=clock_timestamp();
 end if;
 select * into strict mine from public.pingme_accounts where owner_id=me;
 select lower(email) into strict addr from auth.users where id=me and email_confirmed_at is not null;
 select details into bank from pingme_private.payee where exists(select from pingme_private.store_admins);
 select count(*),coalesce(bool_or(buyer=me),false) into used,redeemed from pingme_private.pin_launch;
 if op='view' then
  select coalesce(jsonb_agg(x order by (x.stage='pending') desc,x.created desc),'[]') into result from (
   select n.id,n.code,n.old_code,n.email,n.created,n.deadline,case when n.stage='reserved' and n.deadline<=now() then 'expired' else n.stage end stage,
    n.destination,n.destination='PROMO100' as promo,n.proof is not null as has_proof from pingme_private.number_orders n
    where n.buyer=me or (manager and n.stage in ('pending','approved','rejected'))) x;
  return jsonb_build_object('admin',manager,'remaining',100-used,'redeemed',redeemed,'email',addr,'number',mine.contact_pin,'ready',bank is not null,'items',result);
 elsif op='proof' then
  select * into strict item from pingme_private.number_orders where id=(data->>'id')::uuid and (buyer=me or manager) and proof is not null;
  return to_jsonb(replace(encode(item.proof,'base64'),chr(10),''));
 elsif op in ('reserve','claim') and not manager then
  if op='reserve' and used<100 then raise exception 'Promo active';end if;
  if op='claim' and (used>=100 or redeemed or data->>'old' is distinct from mine.contact_pin) then raise exception 'Refresh promo';end if;
  if op='reserve' and bank is null then raise exception 'Offline';end if;
  if lower(btrim(data->>'email')) is distinct from addr or addr is null then raise exception 'Email mismatch';end if;
  if candidate is null or candidate !~ '^[0-9]{6}$' or exists(select from public.pingme_accounts where contact_pin=candidate)
    or exists(select from pingme_private.retired_numbers where code=candidate)
    or exists(select from pingme_private.number_orders where (code=candidate or buyer=me) and stage in ('pending','reserved')) then raise exception 'Unavailable';end if;
  if op='claim' then
    insert into pingme_private.pin_launch(buyer,token) values(me,used+1);
    insert into pingme_private.retired_numbers(code) values(mine.contact_pin);
    update public.pingme_accounts set contact_pin=candidate where owner_id=me and contact_pin=mine.contact_pin;
    if not found then raise exception 'Account changed'; end if;
    update pingme_private.rooms set rev=rev+1 where mine.pin=any(members);
    insert into pingme_private.number_orders(buyer,code,old_code,email,destination,stage,decided)
     values(me,candidate,mine.contact_pin,addr,'PROMO100','approved',now());
    return jsonb_build_object('number',candidate,'remaining',99-used);
  end if;
  insert into pingme_private.number_orders(buyer,code,old_code,email,destination,stage) values(me,candidate,mine.contact_pin,addr,bank,'reserved');
 elsif op in ('send','cancel') and not manager then
  select * into strict item from pingme_private.number_orders where id=(data->>'id')::uuid and stage='reserved' and buyer=me and deadline>clock_timestamp() for update;
  if op='cancel' then update pingme_private.number_orders set stage='cancelled' where id=item.id;return 'true'::jsonb;end if;
  if item.email is distinct from addr or coalesce(length(data->>'proof'),0) not between 172 and 1200000 then raise exception 'Check receipt';end if;
  update pingme_private.number_orders set proof=decode(data->>'proof','base64'),stage='pending' where id=item.id;
  insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text,number_order_id)
   select mine.pin,a.pin,'PIN '||mine.contact_pin,'💎 Pesanan PIN cantik · Rp10.000',item.id
    from pingme_private.store_admins m join public.pingme_accounts a on a.owner_id=m.owner_id;
  if not found then raise exception 'Offline';end if;
 elsif op in ('approve','reject') and manager then
  select * into strict item from pingme_private.number_orders where id=(data->>'id')::uuid and stage='pending' and proof is not null and buyer<>me for update;
  if op='approve' then
   if not exists(select from auth.users where id=item.buyer and email_confirmed_at is not null and lower(email)=item.email)
     or exists(select from pingme_private.retired_numbers where code=item.code) then raise exception 'Email or number changed';end if;
   insert into pingme_private.retired_numbers(code) values(item.old_code);
   update public.pingme_accounts set contact_pin=item.code where owner_id=item.buyer and contact_pin=item.old_code;
   if not found then raise exception 'Account changed';end if;
   update pingme_private.rooms set rev=rev+1 where (select pin from public.pingme_accounts where owner_id=item.buyer)=any(members);
  end if;
  update pingme_private.number_orders set stage=case when op='approve' then 'approved' else 'rejected' end,reviewer=me,decided=now() where id=item.id;
  insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text,number_order_id)
  select mine.pin,a.pin,'Admin PingMe',case when op='approve' then '💎 PIN baru aktif · '||item.code else 'Pesanan PIN ditolak. Hubungi admin.' end,item.id
   from public.pingme_accounts a where a.owner_id=item.buyer;
 else raise exception 'Not allowed';end if;
 return 'true'::jsonb;
end $$;
