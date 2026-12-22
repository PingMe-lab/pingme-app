-- Only the encrypted recovery envelope is stored here. Its opening key stays in the file.
create table pingme_private.backup_envelopes(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.pingme_accounts(owner_id) on delete cascade,
 sealed text not null check(length(sealed) between 80 and 1000),
 created timestamptz not null default now()
);
create index backup_by_owner on pingme_private.backup_envelopes(owner_id,created);
create function public.pingme_portable(op text,data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); token uuid; result jsonb;
begin
 if u is null or not exists(select 1 from auth.sessions s join auth.users a on s.user_id=a.id
   where s.user_id=u and s.id=(auth.jwt()->>'session_id')::uuid and a.email_confirmed_at is not null
   and (pingme_private.is_current() or (s.created_at>now()-interval '30 minutes' and
    (auth.jwt()->'amr') @> '[{"method":"password"}]'::jsonb and not exists(
    select 1 from pingme_private.devices d where d.owner_id=u and d.claimed>=s.created_at))))
 then raise exception 'Sign in again';end if;
 if op='put' and pingme_private.is_current() then
   perform 1 from public.pingme_accounts where owner_id=u for update;
   if (select count(*) from pingme_private.backup_envelopes where owner_id=u and created>now()-interval '1 day')>=30 then raise exception 'Limit';end if;
   insert into pingme_private.backup_envelopes(owner_id,sealed) values(u,data->>'sealed') returning id into token;
   return to_jsonb(token);
 elsif op='get' then
   select to_jsonb(sealed) into strict result from pingme_private.backup_envelopes where owner_id=u and id=(data->>'id')::uuid;
   return result;
 elsif op='public_key' then
   select k.bundle into result from public.pingme_accounts a join pingme_private.device_keys k using(pin) where a.owner_id=u;
   return result;
 end if;
 raise exception 'Invalid operation';
end $$;
create table pingme_private.channels(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references public.pingme_accounts(owner_id) on delete cascade,
 title text not null check(length(title) between 1 and 65),description text not null check(length(description)<=350),
 updated timestamptz not null default now());
create table pingme_private.followers(
 channel uuid references pingme_private.channels on delete cascade,
 member uuid references public.pingme_accounts(owner_id) on delete cascade,primary key(channel,member));
create table pingme_private.broadcasts(
 id bigint generated always as identity primary key,channel uuid not null references pingme_private.channels on delete cascade,
 body text not null check(length(body)<=3000),photo text check(length(photo)<=260000 and photo ~ '^data:image/jpeg;base64,[a-zA-Z0-9+/]+=*$'),
 sent timestamptz not null default now(),check(length(body)>0 or photo is not null));
create index broadcast_order on pingme_private.broadcasts(channel,id desc);
create table pingme_private.channel_reactions(
 post bigint references pingme_private.broadcasts on delete cascade,member uuid references public.pingme_accounts(owner_id) on delete cascade,
 emoji text not null check(emoji in ('👍','❤️','👏','🙏')), primary key(post,member));
alter table pingme_private.backup_envelopes enable row level security;
alter table pingme_private.channels enable row level security;
alter table pingme_private.followers enable row level security;
alter table pingme_private.broadcasts enable row level security;
alter table pingme_private.channel_reactions enable row level security;
revoke all on pingme_private.backup_envelopes,pingme_private.channels,pingme_private.followers,pingme_private.broadcasts,pingme_private.channel_reactions from public,anon,authenticated;
create function public.pingme_channel(op text,data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); cid uuid:=(data->>'id')::uuid; pid bigint:=(data->>'post')::bigint; own boolean; result jsonb;
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive';end if;
 if op='create' then
  perform 1 from public.pingme_accounts where owner_id=u for update;
  if (select count(*) from pingme_private.channels where owner_id=u)>=10 then raise exception 'Limit';end if;
  insert into pingme_private.channels(owner_id,title,description) values(u,trim(data->>'title'),trim(coalesce(data->>'description',''))) returning id into cid;
  return to_jsonb(cid);
 end if;
 if op='list' then
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (
   select c.id,c.title,c.description,c.owner_id=u as mine,
   exists(select 1 from pingme_private.followers f where f.channel=c.id and f.member=u) as following,
   (select count(*) from pingme_private.followers f where f.channel=c.id) as followers
   from pingme_private.channels c where (cid is null or c.id=cid) and strpos(lower(c.title),lower(left(coalesce(data->>'q',''),65)))>0
   order by mine desc,following desc,c.updated desc,c.id limit 40 offset greatest(0,coalesce((data->>'offset')::int,0))) x;
  return result;
 end if;
 select owner_id=u into strict own from pingme_private.channels where id=cid;
 if op='read' then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]') into result from (
   select b.id,b.body,b.photo,b.sent,(select emoji from pingme_private.channel_reactions r where r.post=b.id and r.member=u) as mine,
   (select jsonb_object_agg(z.emoji,z.n) from (select emoji,count(*) n from pingme_private.channel_reactions where post=b.id group by emoji) z) as reactions
   from pingme_private.broadcasts b where b.channel=cid and (pid is null or b.id<pid) order by b.id desc limit 8)x;
  return result;
 elsif op='follow' and not own then
  if (data->>'on')::boolean then insert into pingme_private.followers values(cid,u) on conflict do nothing;
  else delete from pingme_private.followers where channel=cid and member=u;end if;
 elsif op='react' and exists(select 1 from pingme_private.broadcasts where channel=cid and id=pid) then
  if data->>'emoji'='' then delete from pingme_private.channel_reactions where post=pid and member=u;
  else insert into pingme_private.channel_reactions values(pid,u,data->>'emoji') on conflict(post,member) do update set emoji=excluded.emoji; end if;
 elsif op='post' and own then
  perform 1 from pingme_private.channels where id=cid for update;
  if (select count(*) from pingme_private.broadcasts where channel=cid and sent>now()-interval '1 day')>=40 then raise exception 'Limit';end if;
  insert into pingme_private.broadcasts(channel,body,photo) values(cid,trim(coalesce(data->>'body','')),data->>'photo');
  update pingme_private.channels set updated=now() where id=cid;
 elsif op='remove' and own then delete from pingme_private.broadcasts where channel=cid and id=pid;
 elsif op='delete' and own then delete from pingme_private.channels where id=cid and owner_id=u;
 else raise exception 'Not allowed';end if;
 return 'true';
end $$;
revoke all on function public.pingme_portable(text,jsonb),public.pingme_channel(text,jsonb) from public,anon;
grant execute on function public.pingme_portable(text,jsonb),public.pingme_channel(text,jsonb) to authenticated;
