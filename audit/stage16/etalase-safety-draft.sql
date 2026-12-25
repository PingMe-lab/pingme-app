-- DRAFT ONLY: requires isolated regression and coordinated client rollout.
begin;
create table pingme_private.etalase_control(singleton boolean primary key default true check(singleton),active boolean not null default true);
insert into pingme_private.etalase_control default values;
create table pingme_private.etalase_blocks(product_id uuid primary key);
create table pingme_private.etalase_events(id uuid primary key default gen_random_uuid(),actor uuid not null,action text not null,product_id uuid,reason text,created timestamptz not null default now());
create table pingme_private.etalase_reports(product_id uuid not null,reporter uuid not null,reason text not null,created timestamptz not null default now(),primary key(product_id,reporter));
alter table pingme_private.etalase_control enable row level security;
revoke all on pingme_private.etalase_control from public,anon,authenticated;
alter table pingme_private.etalase_blocks enable row level security;
revoke all on pingme_private.etalase_blocks from public,anon,authenticated;
alter table pingme_private.etalase_events enable row level security;
revoke all on pingme_private.etalase_events from public,anon,authenticated;
alter table pingme_private.etalase_reports enable row level security;
revoke all on pingme_private.etalase_reports from public,anon,authenticated;
CREATE OR REPLACE FUNCTION pingme_private.shop(op text, data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 me uuid:=auth.uid(); manager boolean; slots int; bank pingme_private.payee%rowtype; queue jsonb; catalog jsonb; oid uuid; jpg bytea; enabled boolean;
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive';end if;
 select exists(select from pingme_private.store_admins where owner_id=me) into manager;
 if op='etalase_toggle' and manager then
  select active into strict enabled from pingme_private.etalase_control where singleton for update;
 else
  select active into strict enabled from pingme_private.etalase_control where singleton for share;
 end if;
 if op in ('publish','edit_product','order') and not enabled then raise exception 'Etalase suspended'; end if;
 if op in ('publish','edit_product') and (data->>'terms_version') is distinct from '2026-12-25-v1' then raise exception 'Terms required'; end if;
 if op='etalase_toggle' and manager then
  if jsonb_typeof(data->'active') is distinct from 'boolean' then raise exception 'Invalid state'; end if;
  update pingme_private.etalase_control set active=(data->>'active')::boolean where singleton;
  insert into pingme_private.etalase_events(actor,action,reason) values(me,op,data->>'active');
 elsif op='moderate' and manager then
  if length(btrim(coalesce(data->>'reason',''))) not between 5 and 500 then raise exception 'Reason required'; end if;
  insert into pingme_private.etalase_blocks(product_id) select id from pingme_private.products where id=(data->>'id')::uuid on conflict do nothing;
  if not found then raise exception 'Product unavailable'; end if;
  insert into pingme_private.etalase_events(actor,action,product_id,reason) values(me,op,(data->>'id')::uuid,btrim(data->>'reason'));
 elsif op='reports' and manager then
  return (select coalesce(jsonb_agg(to_jsonb(r) order by r.created desc),'[]'::jsonb) from (select product_id,reason,created from pingme_private.etalase_reports order by created desc limit 100) r);
 elsif op='report_product' then
  if length(btrim(coalesce(data->>'reason',''))) not between 5 and 500 then raise exception 'Reason required'; end if;
  insert into pingme_private.etalase_reports(product_id,reporter,reason) select id,me,btrim(data->>'reason') from pingme_private.products where id=(data->>'id')::uuid and seller<>me and enabled and not exists(select from pingme_private.etalase_blocks b where b.product_id=products.id) on conflict do nothing;
  if not found then raise exception 'Report unavailable or already submitted'; end if;
 elsif op='bank' and manager then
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
  if exists(select from pingme_private.etalase_blocks where product_id=(data->>'id')::uuid) or exists(select from pingme_private.etalase_reports where product_id=(data->>'id')::uuid) then raise exception 'Product under review'; end if;
  delete from pingme_private.products where id=(data->>'id')::uuid and seller=me;
  if not found then raise exception 'Not yours';end if;
 elsif op='edit_product' then
  if exists(select from pingme_private.etalase_blocks where product_id=(data->>'id')::uuid) then raise exception 'Product under review'; end if;
  update pingme_private.products
   set title=btrim(data->>'title'),price=btrim(data->>'price'),
       description=data->>'description',image=data->>'image',extra_images=data->'extra_images',revision=revision+1
   where id=(data->>'id')::uuid and seller=me and revision=(data->>'revision')::integer;
  if not found then raise exception 'Product unavailable'; end if;
  insert into pingme_private.etalase_events(actor,action,product_id,reason) values(me,'accept_terms',(data->>'id')::uuid,'2026-12-25-v1');
 elsif op='publish' then
  perform 1 from public.pingme_accounts where owner_id=me for update;
  if (select count(*) from pingme_private.products where seller=me)>=(select 1+count(*) from pingme_private.orders where buyer=me and expires>now()) then raise exception 'Slot full';end if;
  insert into pingme_private.products(seller,title,price,description,image,extra_images) values(me,btrim(data->>'title'),btrim(data->>'price'),coalesce(data->>'description',''),coalesce(data->>'image',''),coalesce(data->'extra_images','[]'::jsonb)) returning id into oid;
  insert into pingme_private.etalase_events(actor,action,product_id,reason) values(me,'accept_terms',oid,'2026-12-25-v1');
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
   select p.id,p.title,p.price,p.description,p.image,p.extra_images,p.revision,p.created,a.contact_pin,p.seller=me as mine, exists(select from pingme_private.etalase_blocks b where b.product_id=p.id) as moderated,
    p.pos<=1+(select count(*) from pingme_private.orders where buyer=p.seller and expires>now()) as live
   from ranked p join public.pingme_accounts a on a.owner_id=p.seller
  ) select coalesce(jsonb_agg(s order by s.mine desc,s.created desc),'[]') into catalog from shown s where (enabled and s.live and not exists(select from pingme_private.etalase_blocks b where b.product_id=s.id)) or s.mine or manager;
  return jsonb_build_object('etalase_enabled',enabled,'admin',manager,'slots',slots,'bank',bank.details,'version',bank.version,'orders',queue,'products',catalog);
 else raise exception 'Not permitted';end if;
 return 'true'::jsonb;
end $function$
;
commit;
