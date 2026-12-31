begin;
create role anon;
create role authenticated;
create schema auth;
create schema pingme_private;
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function pingme_private.is_current() returns boolean language sql as $$select true$$;
create table public.pingme_accounts(owner_id uuid primary key,pin text);
create table pingme_private.pictures(pin text primary key,photo text,version uuid default gen_random_uuid());
create function pingme_private.chat(op text,data jsonb) returns jsonb language plpgsql as $$
declare me text; p record;
begin
 select pin into strict me from public.pingme_accounts where owner_id=auth.uid();
 if op='photo' then
  insert into pingme_private.pictures(pin,photo) values(me,data->>'photo')
  on conflict(pin) do update set photo=excluded.photo,version=gen_random_uuid();
  return 'true';
 end if;
 select * into p from pingme_private.pictures where data ? pin and (pin=me or me='friend');
 if not found then return '{}';end if;
 return jsonb_build_object(p.pin,jsonb_build_object('version',p.version,'photo',p.photo));
end $$;
-- MIGRATION
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();c uuid:=gen_random_uuid();img text:='data:image/jpeg;base64,/9j/YQ==';req jsonb:='{"peer":"owner"}';v jsonb;
begin
 insert into public.pingme_accounts values(a,'owner'),(b,'friend'),(c,'other');
 perform set_config('test.uid',a::text,true);
 perform pingme_private.chat('photo','{"photo":"old"}');
 if public.pingme_portrait('view',req)->>'hd' is not null then raise exception 'legacy image';end if;
 v:=public.pingme_portrait('save',jsonb_build_object('photo','tiny','hd',img,'peer','other'));
 if public.pingme_portrait('view',req)->'version' is distinct from v then raise exception 'version';end if;
 perform set_config('test.uid',b::text,true);
 if public.pingme_portrait('view',req)->>'hd' is distinct from img then raise exception 'missing HD';end if;
 perform set_config('test.uid',c::text,true);
 if public.pingme_portrait('view',req) is distinct from 'null'::jsonb then raise exception 'wrong audience';end if;
 perform set_config('test.uid',a::text,true);
 perform pingme_private.chat('photo','{"photo":"replacement"}');
 if public.pingme_portrait('view',req)->>'hd' is not null then raise exception 'stale image';end if;
end $$;
rollback;
