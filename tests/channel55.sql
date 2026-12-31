begin;
create role anon;
create role authenticated;
create schema auth;
create schema pingme_private;
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function pingme_private.is_current() returns boolean language sql as $$select true$$;
create table public.pingme_accounts(owner_id uuid primary key);
create table pingme_private.channels(id uuid primary key default gen_random_uuid(),owner_id uuid,title text,description text,updated timestamptz default now());
create table pingme_private.followers(channel uuid,member uuid,primary key(channel,member));
create table pingme_private.broadcasts(id bigserial primary key,channel uuid,body text,photo text,sent timestamptz default now());
create table pingme_private.channel_reactions(post bigint,member uuid,emoji text,primary key(post,member));
-- MIGRATION
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();c uuid;other uuid;p bigint;rows jsonb;
begin
 insert into public.pingme_accounts values(a),(b);
 perform set_config('test.uid',a::text,true);
 c:=(public.pingme_channel('create','{"title":"first"}')#>>'{}')::uuid;
 perform public.pingme_channel('post',jsonb_build_object('id',c,'body','old','photo','pic'));
 select id into p from pingme_private.broadcasts where channel=c;
 perform set_config('test.uid',b::text,true);
 other:=(public.pingme_channel('create','{"title":"second"}')#>>'{}')::uuid;
 perform public.pingme_channel('follow',jsonb_build_object('id',c,'on',true));
 perform public.pingme_channel('react',jsonb_build_object('id',c,'post',p,'emoji','👍'));
 begin
  perform public.pingme_channel('edit_channel',jsonb_build_object('id',c,'title','no'));
  raise exception 'nonowner edited channel';
 exception when others then if sqlerrm<>'Not allowed' then raise;end if;end;
 begin
  perform public.pingme_channel('edit_post',jsonb_build_object('id',c,'post',p,'body','no'));
  raise exception 'nonowner edited post';
 exception when others then if sqlerrm<>'Not allowed' then raise;end if;end;
 begin
  perform public.pingme_channel('edit_post',jsonb_build_object('id',other,'post',p,'body','no'));
  raise exception 'wrong channel';
 exception when others then if sqlerrm<>'Not allowed' then raise;end if;end;
 perform set_config('test.uid',a::text,true);
 perform public.pingme_channel('edit_channel',jsonb_build_object('id',c,'title','updated','description','new'));
 perform public.pingme_channel('edit_post',jsonb_build_object('id',c,'post',p,'body','edited'));
 rows:=public.pingme_channel('list','{"id":null,"scope":"mine","q":"","offset":0}');
 if jsonb_array_length(rows)<>1 or rows->0->>'title' is distinct from 'updated' or rows->0->>'followers' is distinct from '1' then raise exception 'owner list';end if;
 rows:=public.pingme_channel('read',jsonb_build_object('id',c,'post',null));
 if rows->0->>'body' is distinct from 'edited' or rows->0->>'photo' is distinct from 'pic' or rows->0->'reactions'->>'👍' is distinct from '1' then raise exception 'post';end if;
 perform public.pingme_channel('edit_post',jsonb_build_object('id',c,'post',p,'body','caption','photo',null));
 if exists(select from pingme_private.broadcasts where id=p and photo is not null) then raise exception 'photo';end if;
end $$;
rollback;
