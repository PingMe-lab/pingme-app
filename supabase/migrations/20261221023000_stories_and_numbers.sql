create table pingme_private.stories(
 id uuid primary key default gen_random_uuid(), author text not null references public.pingme_accounts(pin) on delete cascade,
 label text not null, body text not null, photo bytea, sent timestamptz not null default now()
);
create index stories_sent on pingme_private.stories(sent);
alter table pingme_private.stories enable row level security;
revoke all on pingme_private.stories from public,anon,authenticated;
create function pingme_private.story(op text,data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me text; result jsonb; jpg bytea; body_text text:=btrim(coalesce(data->>'text',''));
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive';end if;
 select pin into strict me from public.pingme_accounts where owner_id=auth.uid();
 if op='post' then
  delete from pingme_private.stories where sent<=now()-interval '24 hours';
  if coalesce(data->>'image','')<>'' then
   jpg:=decode(data->>'image','base64');
   if octet_length(jpg) not between 128 and 900000 or substring(jpg from 1 for 3)<>decode('ffd8ff','hex') then raise exception 'Image';end if;
  end if;
  if length(body_text)>1000 or (jpg is null and body_text='') then raise exception 'Empty';end if;
  insert into pingme_private.stories(author,label,body,photo) values(me,left(coalesce(data->>'name','PingMe'),80),body_text,jpg);
  return 'true'::jsonb;
 elsif op='remove' then
  delete from pingme_private.stories where id=(data->>'id')::uuid and author=me;
  if not found then raise exception 'Not yours';end if;
  return 'true'::jsonb;
 elsif op in ('list','photo') then
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'pin',s.author,'author',s.label,'text',s.body,'ts',floor(extract(epoch from s.sent)*1000),'hasImage',s.photo is not null,
   'img',case when op='photo' then replace(encode(s.photo,'base64'),chr(10),'') end) order by s.sent desc),'[]') into result
   from pingme_private.stories s where s.sent>now()-interval '24 hours' and (op='list' or s.id=(data->>'id')::uuid)
   and (me=s.author or exists(select from pingme_private.rooms r where me=any(r.members) and s.author=any(r.members))
   or (exists(select from public.pingme_inbox i where i.sender_pin=s.author and i.receiver_pin=me and i.text !~ '^__[A-Z0-9_]+__$' and i.ad_order_id is null and i.number_order_id is null)
   and exists(select from public.pingme_inbox i where i.sender_pin=me and i.receiver_pin=s.author and i.text !~ '^__[A-Z0-9_]+__$' and i.ad_order_id is null and i.number_order_id is null)));
  return result;
 end if;
 raise exception 'Invalid operation';
end $$;
revoke all on function pingme_private.story(text,jsonb) from public,anon;
grant execute on function pingme_private.story(text,jsonb) to authenticated;
create function public.pingme_story(op text,data jsonb) returns jsonb language sql security invoker set search_path='' as $$select pingme_private.story(op,data)$$;
revoke all on function public.pingme_story(text,jsonb) from public,anon;
grant execute on function public.pingme_story(text,jsonb) to authenticated;

create table pingme_private.retired_numbers(code text primary key);
create table pingme_private.number_orders(
 id uuid primary key default gen_random_uuid(), buyer uuid not null references public.pingme_accounts(owner_id) on delete cascade,
 code text not null check(code ~ '^[0-9]{6}$'), old_code text not null,email text not null,destination text not null,
 stage text not null check(stage in ('reserved','pending','approved','rejected','expired','cancelled')),
 created timestamptz not null default now(),deadline timestamptz not null default now()+interval '30 minutes',
 proof bytea check(octet_length(proof) between 128 and 900000 and substring(proof from 1 for 3)=decode('ffd8ff','hex') and substring(proof from octet_length(proof)-1)=decode('ffd9','hex')),
 reviewer uuid, decided timestamptz);
create unique index hold_code on pingme_private.number_orders(code) where stage in ('reserved','pending');
create unique index hold_owner on pingme_private.number_orders(buyer) where stage in ('reserved','pending');
alter table pingme_private.retired_numbers enable row level security;
alter table pingme_private.number_orders enable row level security;
revoke all on pingme_private.retired_numbers,pingme_private.number_orders from public,anon,authenticated;
alter table public.pingme_inbox add column number_order_id uuid references pingme_private.number_orders(id) on delete set null;

create or replace function pingme_private.set_number() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(711216);
 loop
  new.contact_pin:=nextval('pingme_private.contact_number')::text;
  exit when not exists(select from public.pingme_accounts a where a.contact_pin=new.contact_pin)
   and not exists(select from pingme_private.retired_numbers n where n.code=new.contact_pin)
   and not exists(select from pingme_private.number_orders n where n.code=new.contact_pin and (stage='pending' or (stage='reserved' and deadline>now())));
 end loop;
 return new;
end $$;

create function pingme_private.pretty(op text,data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); manager boolean; mine public.pingme_accounts%rowtype; addr text; bank text; item pingme_private.number_orders%rowtype;
 candidate text:=btrim(data->>'code'); result jsonb;
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive';end if;
 select exists(select from pingme_private.store_admins where owner_id=me) into manager;
 if op in ('reserve','send','cancel','approve','reject') then
  perform pg_advisory_xact_lock(711216);
  update pingme_private.number_orders set stage='expired' where stage='reserved' and deadline<=clock_timestamp();
 end if;
 select * into strict mine from public.pingme_accounts where owner_id=me;
 select lower(email) into strict addr from auth.users where id=me and email_confirmed_at is not null;
 select details into bank from pingme_private.payee where exists(select from pingme_private.store_admins);
 if op='view' then
  select coalesce(jsonb_agg(x order by (x.stage='pending') desc,x.created desc),'[]') into result from (
   select n.id,n.code,n.old_code,n.email,n.created,n.deadline,case when n.stage='reserved' and n.deadline<=now() then 'expired' else n.stage end stage,
    n.destination,n.proof is not null as has_proof from pingme_private.number_orders n
    where n.buyer=me or (manager and n.stage in ('pending','approved','rejected'))) x;
  return jsonb_build_object('admin',manager,'email',addr,'number',mine.contact_pin,'ready',bank is not null,'items',result);
 elsif op='proof' then
  select * into strict item from pingme_private.number_orders where id=(data->>'id')::uuid and (buyer=me or manager) and proof is not null;
  return to_jsonb(replace(encode(item.proof,'base64'),chr(10),''));
 elsif op='reserve' and not manager then
  if bank is null then raise exception 'Offline';end if;
  if lower(btrim(data->>'email')) is distinct from addr or addr is null then raise exception 'Email mismatch';end if;
  if candidate is null or candidate !~ '^[0-9]{6}$' or exists(select from public.pingme_accounts where contact_pin=candidate)
    or exists(select from pingme_private.retired_numbers where code=candidate)
    or exists(select from pingme_private.number_orders where (code=candidate or buyer=me) and stage in ('pending','reserved')) then raise exception 'Unavailable';end if;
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
revoke all on function pingme_private.pretty(text,jsonb) from public,anon;
grant execute on function pingme_private.pretty(text,jsonb) to authenticated;
create function public.pingme_pretty(op text,data jsonb) returns jsonb language sql security invoker set search_path='' as $$select pingme_private.pretty(op,data)$$;
revoke all on function public.pingme_pretty(text,jsonb) from public,anon;
grant execute on function public.pingme_pretty(text,jsonb) to authenticated;
