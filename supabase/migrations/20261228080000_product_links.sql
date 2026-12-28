-- Only a seller can publish an external link. No anonymous catalog or table grants.
create schema pingme_links;
revoke all on schema pingme_links from public,anon,authenticated;
grant usage on schema pingme_links to anon,authenticated;
create table pingme_links.links(
 product uuid primary key references pingme_private.products(id) on delete cascade,
 token uuid unique not null default gen_random_uuid()
);
alter table pingme_links.links enable row level security;
revoke all on pingme_links.links from public,anon,authenticated;
create function pingme_links.live(pid uuid) returns boolean language sql stable set search_path='' as $$
 select exists(
 select from pingme_private.products p join public.pingme_accounts a on a.owner_id=p.seller
 where p.id=pid and (select count(*) from pingme_private.products x
 where x.seller=p.seller and (x.created,x.id)<(p.created,p.id))
 <=(select count(*) from pingme_private.orders o where o.buyer=p.seller and o.expires>now()))
$$;
revoke all on function pingme_links.live(uuid) from public,anon,authenticated;
create function pingme_links.manage(pid uuid,act text) returns uuid language plpgsql security definer set search_path='' as $$
declare key_id uuid; mine boolean;
begin
 if auth.uid() is null or pingme_private.is_current() is not true then raise exception 'Inactive'; end if;
 select seller=auth.uid() into mine from pingme_private.products where id=pid for update;
 if mine and act='stop' then delete from pingme_links.links where product=pid; return null; end if;
 if not pingme_links.live(pid) then return null; end if;
 if mine and act='start' then insert into pingme_links.links(product) values(pid) on conflict(product) do nothing; end if;
 select token into key_id from pingme_links.links where product=pid;
 return key_id;
end $$;
create function pingme_links.preview(code uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'title',p.title,'price',p.price,'description',p.description,'image',p.image,'extra_images',p.extra_images)
 from pingme_links.links l join pingme_private.products p on p.id=l.product
 where l.token=code and pingme_links.live(l.product)
$$;
create function public.pingme_product_link(pid uuid,act text) returns uuid language sql security invoker set search_path='' as $$select pingme_links.manage(pid,act)$$;
create function public.pingme_product_preview(code uuid) returns jsonb language sql stable security invoker set search_path='' as $$select pingme_links.preview(code)$$;
revoke all on function pingme_links.manage(uuid,text),public.pingme_product_link(uuid,text),pingme_links.preview(uuid),public.pingme_product_preview(uuid) from public,anon,authenticated;
grant execute on function pingme_links.manage(uuid,text),public.pingme_product_link(uuid,text) to authenticated;
grant execute on function pingme_links.preview(uuid),public.pingme_product_preview(uuid) to anon,authenticated;
