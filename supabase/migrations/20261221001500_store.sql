create table pingme_private.store_admins(owner_id uuid primary key references public.pingme_accounts(owner_id) on delete cascade);
create table pingme_private.payee(singleton boolean primary key default true check(singleton), details text not null check(length(details) between 5 and 240),version uuid not null default gen_random_uuid());
create table pingme_private.orders(
 id uuid primary key default gen_random_uuid(),buyer uuid not null references public.pingme_accounts(owner_id) on delete cascade,
 created timestamptz not null default now(),destination text not null,reference text not null check(length(reference) between 3 and 160),
 status text not null default 'Menunggu' check(status in ('Menunggu','Disetujui','Ditolak')), expires timestamptz,reviewed_by uuid,reviewed_at timestamptz);
create unique index one_pending on pingme_private.orders(buyer) where status='Menunggu';
create index buyer_expiry on pingme_private.orders(buyer,expires);
create table pingme_private.products(id uuid primary key default gen_random_uuid(),seller uuid not null references public.pingme_accounts(owner_id) on delete cascade,
 title text not null check(length(title) between 1 and 100),price text not null check(length(price) between 1 and 50),description text not null check(length(description)<=1000),
 image text not null check(length(image)<=64000 and (image='' or image ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$')),created timestamptz not null default now());
create index products_by_seller on pingme_private.products(seller,created,id);
alter table pingme_private.store_admins enable row level security;
alter table pingme_private.payee enable row level security;
alter table pingme_private.orders enable row level security;
alter table pingme_private.products enable row level security;
revoke all on pingme_private.store_admins,pingme_private.payee,pingme_private.orders,pingme_private.products from public,anon,authenticated;

create function pingme_private.shop(op text,data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); manager boolean; slots int; bank pingme_private.payee%rowtype; queue jsonb; catalog jsonb;
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive';end if;
 select exists(select from pingme_private.store_admins where owner_id=me) into manager;
 if op='bank' and manager then
  insert into pingme_private.payee(details) values(btrim(data->>'details')) on conflict(singleton) do update set details=excluded.details,version=gen_random_uuid();
 elsif op='order' and not manager then
  select * into strict bank from pingme_private.payee where version=(data->>'version')::uuid and exists(select from pingme_private.store_admins) for share;
  insert into pingme_private.orders(buyer,destination,reference) values(me,bank.details,btrim(data->>'reference'));
 elsif op in ('approve','reject') and manager then
  update pingme_private.orders set status=case when op='approve' then 'Disetujui' else 'Ditolak' end,
   reviewed_by=me,reviewed_at=now(),expires=case when op='approve' then now()+interval '720 hours' end
   where id=(data->>'id')::uuid and status='Menunggu' and buyer<>me;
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
    (select o.id,a.contact_pin,o.created,o.reference,o.status,o.destination,o.expires,o.expires>now() as active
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
revoke all on function pingme_private.shop(text,jsonb) from public,anon;
grant execute on function pingme_private.shop(text,jsonb) to authenticated;
create function public.pingme_store(op text,data jsonb) returns jsonb language sql security invoker set search_path='' as $$select pingme_private.shop(op,data)$$;
revoke all on function public.pingme_store(text,jsonb) from public,anon;
grant execute on function public.pingme_store(text,jsonb) to authenticated;
