begin;
create role anon;
create role authenticated;
create schema auth;
create schema pingme_private;
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function pingme_private.is_current() returns boolean language sql as $$select true$$;
create table public.pingme_accounts(owner_id uuid primary key);
create table pingme_private.orders(buyer uuid,expires timestamptz);
create table pingme_private.products(id uuid primary key, seller uuid,title text,price text,description text,image text,extra_images jsonb,created timestamptz default now());
-- MIGRATION
select gen_random_uuid() as owner,gen_random_uuid() as pid \gset
insert into public.pingme_accounts values(:'owner');
insert into pingme_private.products values(:'pid',:'owner','Produk','Rp 5','Lengkap','','[]');
set local role authenticated;
select set_config('test.uid',gen_random_uuid()::text,true);
select 1/(public.pingme_product_link(:'pid','start') is null)::int;
select set_config('test.uid',:'owner',true);
select public.pingme_product_link(:'pid','start') as token \gset
set local role anon;
select 1/(not has_function_privilege('anon','public.pingme_product_link(uuid,text)','execute'))::int;
select 1/(not has_table_privilege('anon','pingme_links.links','select'))::int;
select 1/coalesce((public.pingme_product_preview(:'token')->>'description'='Lengkap')::int,0);
select 1/(public.pingme_product_preview(:'pid') is null)::int;
reset role;
insert into pingme_private.products(id,seller,created) values(gen_random_uuid(),:'owner',now()-interval '1 day');
select 1/(public.pingme_product_preview(:'token') is null)::int;
insert into pingme_private.orders values(:'owner',now()+interval '1 day');
select 1/(public.pingme_product_preview(:'token') is not null)::int;
select public.pingme_product_link(:'pid','stop');
select 1/(public.pingme_product_preview(:'token') is null)::int;
rollback;
