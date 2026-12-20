-- Additive, session-bound operations. Existing local groups are not published.
alter table public.pingme_inbox add column client_key uuid;
grant insert(client_key) on public.pingme_inbox to authenticated;
create unique index pingme_client_key on public.pingme_inbox(sender_pin,client_key) where client_key is not null;
create table pingme_private.rooms(
 id uuid primary key default gen_random_uuid(), title text not null check(length(title) between 1 and 100),
 creator text not null references public.pingme_accounts(pin) on delete cascade,
 members text[] not null, admins text[] not null, locked boolean not null default false,
 logo text not null default '', rev bigint not null default 1,
 check(creator=any(admins) and admins <@ members and cardinality(members)<=200)
);
create table pingme_private.posts(
 id bigint generated always as identity primary key, room uuid references pingme_private.rooms(id) on delete cascade,
 author text not null, body text not null check(octet_length(body) between 1 and 64000),
 quote text not null default '', attachment jsonb, edited boolean default false,
 sent timestamptz default now(), rev bigint not null
);
create index posts_rev on pingme_private.posts(room,rev);
create table pingme_private.pictures(pin text primary key references public.pingme_accounts(pin) on delete cascade, photo text not null, version uuid default gen_random_uuid());
create table pingme_private.ringers(pin text primary key references public.pingme_accounts(pin) on delete cascade, sid uuid not null, sealed text not null, last_at timestamptz, last_call uuid);
alter table pingme_private.rooms enable row level security;
alter table pingme_private.posts enable row level security;
alter table pingme_private.pictures enable row level security;
alter table pingme_private.ringers enable row level security;
revoke all on pingme_private.rooms,pingme_private.posts,pingme_private.pictures,pingme_private.ringers from public,anon,authenticated;

create function pingme_private.chat(op text, data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me text; peer text:=data->>'peer'; msg text:=btrim(data->>'text'); picture text:=data->>'photo';
 g pingme_private.rooms%rowtype; m pingme_private.posts%rowtype; result jsonb; arr text[]; admin boolean;
 seq bigint; ping uuid; code text; myrow public.pingme_inbox%rowtype;
begin
 if not pingme_private.is_current() then raise exception 'Inactive session'; end if;
 select pin into strict me from public.pingme_accounts where owner_id=auth.uid();
 if op='subscribe' then
   if length(data->>'sealed') not between 40 and 8000 then raise exception 'Invalid subscription'; end if;
   insert into pingme_private.ringers(pin,sid,sealed) values(me,(auth.jwt()->>'session_id')::uuid,data->>'sealed')
    on conflict(pin) do update set sid=excluded.sid,sealed=excluded.sealed;
   return to_jsonb(me);
 elsif op='ring' then
   ping:=(data->>'call')::uuid;
   if exists(select from public.pingme_inbox where sender_pin=me and receiver_pin=peer and text='__CALL_SIGNAL__'
    and created_at>now()-interval '40 seconds' and extra_html like ('{"id":"'||ping::text||'","mode":"%","action":"offer",%')) then
     update pingme_private.ringers r set last_at=clock_timestamp(),last_call=ping
      where r.pin=peer and r.last_call is distinct from ping and (r.last_at is null or r.last_at<now()-interval '15 seconds')
      and exists(select from pingme_private.devices d join public.pingme_accounts a using(owner_id) join auth.sessions s on s.id=d.sid
        where a.pin=peer and d.sid=r.sid) returning to_jsonb(r.sealed) into result;
   end if;
   return result;
 elsif op='edit_dm' or op='delete_dm' then
   select * into strict myrow from public.pingme_inbox where sender_pin=me and receiver_pin=peer
    and client_key=(data->>'key')::uuid and text !~ '^__[A-Z0-9_]+__$' for update;
   if op='edit_dm' then
     if coalesce(msg,'')='' or msg ~ '^__[A-Z0-9_]+__$' or myrow.extra_html like '{"attachment":%' then raise exception 'Invalid edit'; end if;
     update public.pingme_inbox set text=msg where id=myrow.id;
   else
     update public.pingme_inbox set text='__REMOVED__',extra_html=null,is_ping=false where id=myrow.id;
   end if;
   insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text,extra_html)
    values(me,peer,myrow.sender_name,'__CHANGE__',jsonb_build_object('id',myrow.id,'op',op,'text',case when op='edit_dm' then msg end)::text);
   return 'true'::jsonb;
 elsif op='photo' or op='logo' then
   if picture is null or length(picture)>64000 or (picture<>'' and picture !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$') then raise exception 'Invalid image'; end if;
   if op='photo' then
     insert into pingme_private.pictures(pin,photo) values(me,picture)
       on conflict(pin) do update set photo=excluded.photo,version=gen_random_uuid();
     return 'true'::jsonb;
   end if;
 elsif op='pictures' then
   select jsonb_object_agg(p.pin,jsonb_build_object('photo',p.photo,'version',p.version)) into result from pingme_private.pictures p
    where data ? p.pin and (data->>p.pin) is distinct from p.version::text and
     (p.pin=me or exists(select from public.pingme_inbox i where i.sender_pin=p.pin and i.receiver_pin=me)
       or exists(select from pingme_private.rooms r where me=any(r.members) and p.pin=any(r.members)));
   return coalesce(result,'{}');
 elsif op='create' then
   select array_agg(distinct v) into arr from jsonb_array_elements_text(data->'members') v;
   arr:=array_prepend(me,array_remove(coalesce(arr,'{}'),me));
   if exists(select from unnest(arr) v where not exists(select from public.pingme_accounts a where a.pin=v)) then raise exception 'Unknown contact';end if;
   insert into pingme_private.rooms(title,creator,members,admins) values(msg,me,arr,array[me]) returning id into ping;
   return to_jsonb(ping);
 elsif op='sync' then
   select coalesce(jsonb_agg(case when (data->>r.id::text)::bigint=r.rev then jsonb_build_object('id',r.id)
     else to_jsonb(r)||jsonb_build_object('numbers',(select jsonb_object_agg(a.pin,a.contact_pin) from public.pingme_accounts a where a.pin=any(r.members)),
        'posts',coalesce((select jsonb_agg(to_jsonb(p) order by p.id) from pingme_private.posts p where p.room=r.id and p.rev>coalesce((data->>r.id::text)::bigint,0)),'[]')) end),'[]')
     into result from pingme_private.rooms r where me=any(r.members);
   return result;
 end if;
 select * into strict g from pingme_private.rooms where id=(data->>'room')::uuid and me=any(members) for update;
 admin:=me=any(g.admins);
 seq:=g.rev+1;
 if op='post' then
   if g.locked and not admin then raise exception 'Admins only';end if;
   if data ? 'attachment' and (coalesce(data->'attachment'->>'path','') !~ ('^'||me||'/'||g.id::text||'/[a-f0-9-]{36}$')
     or length((data->'attachment')::text)>1500) then raise exception 'Invalid file';end if;
   insert into pingme_private.posts(room,author,body,quote,rev,attachment) values(g.id,me,msg,left(coalesce(data->>'quote',''),500),seq,data->'attachment');
 elsif op in ('edit','delete') then
   select * into strict m from pingme_private.posts where room=g.id and id=(data->>'id')::bigint and body<>'[Pesan dihapus]';
   if op='delete' and (admin or m.author=me) then
     update pingme_private.posts set body='[Pesan dihapus]',attachment=null,quote='',edited=false,rev=seq where id=m.id;
   elsif op='edit' and m.author=me and m.attachment is null and (admin or not g.locked) then
     update pingme_private.posts set body=msg,edited=true,rev=seq where id=m.id;
   else raise exception 'Not allowed'; end if;
 elsif not admin then raise exception 'Admin required';
 elsif op='lock' then g.locked:=(data->>'locked')::boolean;
 elsif op='logo' then g.logo:=picture;
 elsif op='rename' then g.title:=msg;
 elsif op='add' and exists(select from public.pingme_accounts where pin=peer) then
   if not peer=any(g.members) then g.members:=array_append(g.members,peer);end if;
 elsif op in ('promote','demote','remove') and me=g.creator and peer<>g.creator and peer=any(g.members) then
   g.admins:=array_remove(g.admins,peer);
   if op='promote' then g.admins:=array_append(g.admins,peer);
   elsif op='remove' then g.members:=array_remove(g.members,peer);end if;
 else raise exception 'Not allowed';end if;
 update pingme_private.rooms set title=g.title,admins=g.admins,members=g.members,locked=g.locked,logo=g.logo,rev=seq where id=g.id;
 return 'true'::jsonb;
end $$;
revoke all on function pingme_private.chat(text,jsonb) from public,anon;
grant execute on function pingme_private.chat(text,jsonb) to authenticated;
create function public.pingme_chat(op text,data jsonb) returns jsonb language sql security invoker set search_path='' as $$select pingme_private.chat(op,data)$$;
revoke all on function public.pingme_chat(text,jsonb) from public,anon;
grant execute on function public.pingme_chat(text,jsonb) to authenticated;

create function pingme_private.room_file(path text,writing boolean) returns boolean
language sql stable security definer set search_path='' as $$
 select pingme_private.is_current() and exists(
 select from pingme_private.rooms g join public.pingme_accounts a on a.owner_id=auth.uid()
 where g.id::text=split_part(path,'/',2) and a.pin=any(g.members)
 and path ~ '^PM-[A-F0-9]{12}/[a-f0-9-]{36}/[a-f0-9-]{36}$'
 and (not writing or (split_part(path,'/',1)=a.pin and (not g.locked or a.pin=any(g.admins)))))
$$;
revoke all on function pingme_private.room_file(text,boolean) from public,anon;
grant execute on function pingme_private.room_file(text,boolean) to authenticated;
create policy room_files_get on storage.objects for select to authenticated using(bucket_id='pingme-files' and pingme_private.room_file(name,false));
create policy room_files_put on storage.objects for insert to authenticated with check(bucket_id='pingme-files' and pingme_private.room_file(name,true));
