-- Private receipts are retrieved separately, never embedded in the inbox or shop list.
create table pingme_private.receipts (
 order_id uuid primary key references pingme_private.orders(id) on delete cascade,
 photo bytea not null check(octet_length(photo) between 128 and 900000 and
 substring(photo from 1 for 3)=decode('ffd8ff','hex') and right(encode(substring(photo from octet_length(photo)-1),'hex'),4)='ffd9'),
 received timestamptz not null default now()
);
alter table pingme_private.receipts enable row level security;
revoke all on pingme_private.receipts from public,anon,authenticated;
-- This field is excluded from the client's column-level insert grants.
alter table public.pingme_inbox add column ad_order_id uuid references pingme_private.orders(id) on delete set null;
create unique index ad_notice_once on public.pingme_inbox(receiver_pin,ad_order_id) where ad_order_id is not null;
create or replace function pingme_private.shop(op text,data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); manager boolean; slots int; bank pingme_private.payee%rowtype; queue jsonb; catalog jsonb; oid uuid; jpg bytea;
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive';end if;
 select exists(select from pingme_private.store_admins where owner_id=me) into manager;
 if op='bank' and manager then
  insert into pingme_private.payee(details) values(btrim(data->>'details')) on conflict(singleton) do update set details=excluded.details,version=gen_random_uuid();
 elsif op='proof' then
  select r.photo into strict jpg from pingme_private.receipts r join pingme_private.orders o on o.id=r.order_id
   where o.id=(data->>'id')::uuid and (manager or o.buyer=me);
  return to_jsonb(replace(encode(jpg,'base64'),chr(10),''));
 elsif op in ('order','complete') and not manager then
  if coalesce(length(data->>'proof'),0) not between 172 and 1200000 then raise exception 'Receipt required';end if;
  jpg:=decode(data->>'proof','base64');
  perform 1 from public.pingme_accounts where owner_id=me for update;
  if op='order' then
   if (select count(*) from pingme_private.products where seller=me)<(select 1+count(*) from pingme_private.orders where buyer=me and expires>now()) then raise exception 'Unused slot';end if;
   select * into strict bank from pingme_private.payee where version=(data->>'version')::uuid and exists(select from pingme_private.store_admins) for share;
   insert into pingme_private.orders(buyer,destination,reference) values(me,bank.details,btrim(data->>'reference')) returning id into oid;
  else
   select id into strict oid from pingme_private.orders where id=(data->>'id')::uuid and buyer=me and status='Menunggu' for update;
  end if;
  insert into pingme_private.receipts(order_id,photo) values(oid,jpg);
  insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text,ad_order_id)
   select b.pin,a.pin,'PIN '||b.contact_pin,'📢 Pesanan iklan · Rp50.000 · Periksa bukti transfer',oid
   from pingme_private.store_admins m join public.pingme_accounts a on a.owner_id=m.owner_id
    cross join public.pingme_accounts b where b.owner_id=me;
  if not found then raise exception 'No administrator';end if;
 elsif op in ('approve','reject') and manager then
  update pingme_private.orders set status=case when op='approve' then 'Disetujui' else 'Ditolak' end,
   reviewed_by=me,reviewed_at=now(),expires=case when op='approve' then now()+interval '720 hours' end
   where id=(data->>'id')::uuid and status='Menunggu' and buyer<>me and (op='reject' or exists(select from pingme_private.receipts where order_id=(data->>'id')::uuid));
  if not found then raise exception 'Invalid order';end if;
 elsif op='remove' then
  delete from pingme_private.products where id=(data->>'id')::uuid and seller=me;
  if not found then raise exception 'Not yours';end if;
 elsif op='publish' then
  perform 1 from public.pingme_accounts where owner_id=me for update;
  if (select count(*) from pingme_private.products where seller=me)>=(select 1+count(*) from pingme_private.orders where buyer=me and expires>now()) then raise exception 'Slot full';end if;
  insert into pingme_private.products(seller,title,price,description,image) values(me,btrim(data->>'title'),btrim(data->>'price'),coalesce(data->>'description',''),coalesce(data->>'image',''));
 elsif op='role' then return to_jsonb(manager);
 elsif op='view' then
  select * into bank from pingme_private.payee where exists(select from pingme_private.store_admins);
  select 1+count(*) into slots from pingme_private.orders where buyer=me and expires>now();
  select coalesce(jsonb_agg(q order by (q.status='Menunggu') desc,q.created desc),'[]') into queue from
    (select o.id,exists(select from pingme_private.receipts where order_id=o.id) as has_proof,a.contact_pin,o.created,o.reference,o.status,o.destination,o.expires,o.expires>now() as active
     from pingme_private.orders o join public.pingme_accounts a on a.owner_id=o.buyer where manager or o.buyer=me) q;
  with ranked as (
   select p.*,row_number() over(partition by seller order by created,id) as pos from pingme_private.products p
  ), shown as (
   select p.id,p.title,p.price,p.description,p.image,p.created,a.contact_pin,p.seller=me as mine,
    p.pos<=1+(select count(*) from pingme_private.orders where buyer=p.seller and expires>now()) as live
   from ranked p join public.pingme_accounts a on a.owner_id=p.seller
  ) select coalesce(jsonb_agg(s order by s.mine desc,s.created desc),'[]') into catalog from shown s where s.live or s.mine;
  return jsonb_build_object('admin',manager,'slots',slots,'bank',bank.details,'version',bank.version,'orders',queue,'products',catalog);
 else raise exception 'Not permitted';end if;
 return 'true'::jsonb;
end $$;
