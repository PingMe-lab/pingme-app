begin;
create role anon;
create role authenticated;
create schema auth;
create schema pingme_private;
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function pingme_private.is_current() returns boolean language sql as $$select current_setting('test.active')::boolean$$;
create table public.pingme_accounts(owner_id uuid primary key,pin text unique);
create table pingme_private.stories(id uuid primary key default gen_random_uuid(),author text,label text,body text,sent timestamptz default now());
create table pingme_private.products(id uuid primary key default gen_random_uuid(),seller uuid,image text,extra_images jsonb,revision int default 1);
create function pingme_private.story(op text,data jsonb) returns jsonb language sql as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'pin',author)),'[]') from pingme_private.stories
 where auth.uid()::text not like '%3' and sent>now()-interval '24 hours'
$$;
create function pingme_private.shop(op text,data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if op='publish' then insert into pingme_private.products(seller,image,extra_images) values(auth.uid(),data->>'image',data->'extra_images');
 elsif op='edit_product' then update pingme_private.products set image=data->>'image',extra_images=data->'extra_images',revision=revision+1 where seller=auth.uid() and id=(data->>'id')::uuid;
 if not found then raise exception 'Product unavailable';end if;
 elsif op='view' then return jsonb_build_object('products',(select jsonb_agg(to_jsonb(p)) from pingme_private.products p));
 end if;
 return 'true';
end $$;
grant usage on schema pingme_private to authenticated;
-- MIGRATION
insert into public.pingme_accounts select ('00000000-0000-0000-0000-00000000000'||i)::uuid,'P'||i from generate_series(1,3) i;
set local test.active='true';
set local test.uid='00000000-0000-0000-0000-000000000001';
set local role authenticated;
do $$
declare
 jpg text:=replace(encode(decode('ffd8ff'||repeat('00',150),'hex'),'base64'),chr(10),'');
 webm text:=replace(encode(decode('1a45dfa3'||repeat('00',3500),'hex'),'base64'),chr(10),'');
 pid text;sid text;res jsonb;
begin
 assert not has_function_privilege('anon','public.pingme_media16(text,jsonb)','execute');
 assert not has_table_privilege('authenticated','pingme_private.story_clips','select');
 perform public.pingme_media16('publish',jsonb_build_object('image','cover','extra_images',jsonb_build_array('two'),'hd',jsonb_build_array(jsonb_build_object('jpg',jpg),jsonb_build_object('jpg',jpg))));
 pid:=pingme_private.shop('view','{}')->'products'->0->>'id';
 assert public.pingme_media16('detail',jsonb_build_object('id',pid,'revision',1,'slot',1))=to_jsonb(jpg);
 perform public.pingme_media16('edit_product',jsonb_build_object('id',pid,'image','two','extra_images','[]'::jsonb,'hd','[{"keep":1}]'::jsonb));
 assert public.pingme_media16('detail',jsonb_build_object('id',pid,'revision',2,'slot',0))=to_jsonb(jpg);
 perform public.pingme_media16('edit_product',jsonb_build_object('id',pid,'image','two','extra_images','[]'::jsonb,'hd','[{"keep":0}]'::jsonb));
 assert public.pingme_media16('detail',jsonb_build_object('id',pid,'revision',3,'slot',0))=to_jsonb(jpg);
 perform public.pingme_media16('post_video',jsonb_build_object('mime','video/webm','video',webm));
 res:=public.pingme_media16('list','{}');sid:=res->0->>'id';
 assert res->0->>'hasVideo'='true' and not (res->0 ? 'video');
 perform set_config('test.uid','00000000-0000-0000-0000-000000000002',true);
 assert public.pingme_media16('video',jsonb_build_object('id',sid))->>'video'=webm;
 perform set_config('test.uid','00000000-0000-0000-0000-000000000003',true);
 begin perform public.pingme_media16('video',jsonb_build_object('id',sid));assert false;exception when raise_exception then assert sqlerrm='Unavailable';end;
 begin perform public.pingme_media16('post_video','{"mime":"video/mp4","video":"YWJj"}');assert false;exception when raise_exception then assert sqlerrm='Invalid video';end;
 perform set_config('test.active','false',true);
 begin perform public.pingme_media16('list','{}');assert false;exception when raise_exception then assert sqlerrm='Inactive';end;
end $$;
reset role;
set local test.active='true';
update pingme_private.stories set sent=now()-interval '25 hours';
select public.pingme_media16('list','{}');
do $$ begin assert not exists(select from pingme_private.story_clips);end $$;
rollback;
