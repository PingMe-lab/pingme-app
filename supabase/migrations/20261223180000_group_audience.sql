-- Isolated migration. Unknown audiences stay restricted to the author.
-- Never infer historical readership from the current membership list.
-- Do not narrow access on an existing installation by accident.
-- The rehearsal flag is transaction-local and restricted to disposable databases.
do $guard$
begin
 lock table pingme_private.posts in access exclusive mode;
 if exists(select from pingme_private.posts) and not (
   current_database() in ('pm_disposable','pm_rehearsal')
   and coalesce(current_setting('pingme.rehearsal',true),'')='on'
 ) then raise exception 'Existing group history requires a reviewed migration' using errcode='P3401';
 end if;
 alter table pingme_private.posts add column audience text[], add column object_key text;
end $guard$;
create table pingme_private.legacy_group_posts(
 post_id bigint primary key references pingme_private.posts(id) on delete cascade,
 original_rev bigint not null
);
alter table pingme_private.legacy_group_posts enable row level security;
revoke all on pingme_private.legacy_group_posts from public,anon,authenticated;
insert into pingme_private.legacy_group_posts select id,rev from pingme_private.posts;
update pingme_private.posts set audience=array[author];
alter table pingme_private.posts alter column audience set not null;
-- Recover only unique plain attachment references, never guess encrypted paths.
with refs as (
 select id,author,room,attachment->>'path' as path,
 count(*) over(partition by attachment->>'path') as copies
 from pingme_private.posts where attachment is not null
)
update pingme_private.posts p set object_key=r.path from refs r
 where r.id=p.id and r.copies=1 and p.body<>'[Pesan dihapus]'
 and r.path ~ ('^'||r.author||'/'||r.room::text||'/[a-f0-9-]{36}$')
 and exists(select from storage.objects o where o.bucket_id='pingme-files' and o.name=r.path);
-- Operator-only, revision-bound approval for a verified historical recipient.
-- A membership check alone is NOT evidence. No client grants.
create function pingme_private.restore_group_reader(target uuid,post_id_arg bigint,expected_rev bigint,reader text)
 returns boolean language plpgsql security invoker set search_path='' as $$
declare seq bigint;
begin
 select rev+1 into seq from pingme_private.rooms where id=target and reader=any(members) for update;
 if seq is null then return false; end if;
 update pingme_private.posts p set audience=array_append(p.audience,reader),rev=seq
 from pingme_private.legacy_group_posts l where l.post_id=p.id and p.id=post_id_arg
 and p.room=target and l.original_rev=expected_rev and not p.edited and not reader=any(p.audience)
 and p.body<>'[Pesan dihapus]' and p.body not like 'P22.%'
 and (p.attachment is null or p.object_key is not null);
 if not found then return false; end if;
 update pingme_private.rooms set rev=seq where id=target;
 return true;
end $$;
revoke all on function pingme_private.restore_group_reader(uuid,bigint,bigint,text) from public,anon,authenticated;
-- Keep the binding after deletion to prevent re-use. Do not expose these columns in sync.
create unique index post_object_key on pingme_private.posts(object_key) where object_key is not null;
create or replace function pingme_private.chat(op text, data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me text; peer text:=data->>'peer'; msg text:=btrim(data->>'text'); picture text:=data->>'photo';
 g pingme_private.rooms%rowtype; m pingme_private.posts%rowtype; result jsonb; arr text[]; admin boolean;
 seq bigint; ping uuid; code text; obj text; myrow public.pingme_inbox%rowtype;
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
        'posts',coalesce((select jsonb_agg((to_jsonb(p)-'audience'-'object_key') order by p.id) from pingme_private.posts p where p.room=r.id and me=any(p.audience) and p.rev>coalesce((data->>r.id::text)::bigint,0)),'[]')) end),'[]')
     into result from pingme_private.rooms r where me=any(r.members);
   return result;
 end if;
 select * into strict g from pingme_private.rooms where id=(data->>'room')::uuid and me=any(members) for update;
 admin:=me=any(g.admins);
 seq:=g.rev+1;
 if op='attachment_candidates' then
   -- The author must verify the signed payload locally. Do not expose paths to peers.
   select coalesce(jsonb_agg(to_jsonb(q) order by q.id),'[]'::jsonb) into result from (
    select p.id,p.rev,p.body from pingme_private.posts p
    where p.room=g.id and p.author=me and me=any(p.audience)
     and p.id>coalesce((data->>'after')::bigint,0) and p.body like 'P22.{%'
     and p.object_key is null and p.attachment is null and not p.edited
     and not exists(select from pingme_private.legacy_group_posts l where l.post_id=p.id)
    order by p.id limit 20
   ) q;
   return result;
 elsif op='bind_attachment' then
   obj:=data->>'path';
   select * into strict m from pingme_private.posts p where p.room=g.id
     and p.id=(data->>'id')::bigint and p.rev=(data->>'rev')::bigint
     and p.author=me and me=any(p.audience) and not p.edited and p.body like 'P22.{%'
     and p.object_key is null and p.attachment is null
     and not exists(select from pingme_private.legacy_group_posts l where l.post_id=p.id) for update;
   if obj is null or obj !~ ('^'||me||'/'||g.id::text||'/[a-f0-9-]{36}$')
     or not exists(select from storage.objects o where o.bucket_id='pingme-files' and o.name=obj)
     or (select array_agg(v order by v) from jsonb_array_elements_text(data->'members') v)
       is distinct from (select array_agg(v order by v) from unnest(m.audience) v)
   then raise exception 'Attachment not verified'; end if;
   update pingme_private.posts set object_key=obj,rev=seq where id=m.id;
   update pingme_private.rooms set rev=seq where id=g.id;
   return 'true'::jsonb;
 end if;
 if op='post' then
   if g.locked and not admin then raise exception 'Admins only';end if;
   if data ? 'attachment' and (coalesce(data->'attachment'->>'path','') !~ ('^'||me||'/'||g.id::text||'/[a-f0-9-]{36}$')
     or length((data->'attachment')::text)>1500) then raise exception 'Invalid file';end if;
   obj:=coalesce(data->'attachment'->>'path',data->>'object_path');
   if obj is not null and (obj !~ ('^'||me||'/'||g.id::text||'/[a-f0-9-]{36}$')
      or not exists(select from storage.objects o where o.bucket_id='pingme-files' and o.name=obj))
     then raise exception 'Invalid group object';end if;
   insert into pingme_private.posts(room,author,body,quote,rev,audience,object_key,attachment) values(g.id,me,msg,left(coalesce(data->>'quote',''),500),seq,g.members,obj,data->'attachment');
 elsif op in ('edit','delete') then
   select * into strict m from pingme_private.posts where room=g.id and me=any(audience) and id=(data->>'id')::bigint and body<>'[Pesan dihapus]';
   if op='delete' and (admin or m.author=me) then
     update pingme_private.posts set body='[Pesan dihapus]',attachment=null,quote='',edited=false,rev=seq where id=m.id;
   elsif op='edit' and m.author=me and m.object_key is null and m.attachment is null and (admin or not g.locked) then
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
-- The former DM policy also allowed a sender to read arbitrary group paths.
alter policy pingme_download on storage.objects using (
 bucket_id='pingme-files' and (select pingme_private.is_current())
 and name ~ '^PM-[A-F0-9]{12}/PM-[A-F0-9]{12}/[a-f0-9-]{36}$'
 and (select pin from public.pingme_accounts where owner_id=(select auth.uid()))
 in (split_part(name,'/',1),split_part(name,'/',2))
);
create or replace function pingme_private.room_file(path text,writing boolean) returns boolean
language sql stable security definer set search_path='' as $$
 select pingme_private.is_current() and exists(
 select from pingme_private.rooms g join public.pingme_accounts a on a.owner_id=auth.uid()
 where g.id::text=split_part(path,'/',2) and a.pin=any(g.members)
 and path ~ '^PM-[A-F0-9]{12}/[a-f0-9-]{36}/[a-f0-9-]{36}$'
 and case when writing then split_part(path,'/',1)=a.pin and (not g.locked or a.pin=any(g.admins))
 else exists(select from pingme_private.posts p where p.room=g.id and p.object_key=path
   and p.body<>'[Pesan dihapus]' and a.pin=any(p.audience)) end)
$$;
create or replace function pingme_private.alert(op text,data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me text; targets text[]; dest text:=data->>'peer'; k text; row_id bigint; result jsonb; room_id uuid;
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive session'; end if;
 select pin into strict me from public.pingme_accounts where owner_id=auth.uid();
 if op='message' then
   select id into row_id from public.pingme_inbox where sender_pin=me and receiver_pin=dest
     and client_key=(data->>'key')::uuid and created_at>now()-interval '2 minutes'
     and text not in ('__CALL_SIGNAL__','__RECEIPT_READ__','__REMOVED__');
   if row_id is null then return null; end if;
   k:='dm-'||row_id; targets:=array[dest];
 elsif op='group' then
   room_id:=(data->>'room')::uuid;
   select p.id,array(select v from unnest(g.members) v where v<>me and v=any(p.audience)) into row_id,targets from pingme_private.rooms g
     join pingme_private.posts p on p.room=g.id where g.id=room_id and me=any(g.members)
     and p.author=me and p.sent>now()-interval '2 minutes' and not p.edited and p.body<>'[Pesan dihapus]'
     and not exists(select 1 from pingme_private.alert_claims where event='group-'||p.id)
     order by p.id desc limit 1;
   if row_id is null then return null; end if;
   k:='group-'||row_id;
 elsif op='missed' then
   k:=(data->>'call')::uuid::text;
   if k is null or not exists(select 1 from public.pingme_inbox where sender_pin=me and receiver_pin=dest
     and created_at>now()-interval '2 minutes' and text='__CALL_SIGNAL__'
     and extra_html like ('{"id":"'||k||'","mode":"%","action":"offer",%'))
     or not exists(select 1 from public.pingme_inbox where sender_pin=me and receiver_pin=dest
     and created_at>now()-interval '2 minutes' and text='__CALL_SIGNAL__'
     and extra_html like ('{"id":"'||k||'","mode":"%","action":"end"%'))
     or exists(select 1 from public.pingme_inbox where sender_pin=dest and receiver_pin=me
     and created_at>now()-interval '2 minutes' and text='__CALL_SIGNAL__'
     and extra_html like ('{"id":"'||k||'","mode":"%') and extra_html ~ '"action":"(answer|end|busy)"')
     then return null;end if;
   k:='missed-'||me||'-'||k; targets:=array[dest];
 elsif op='test' then
   k:='test-'||me||'-'||floor(extract(epoch from now())/10); targets:=array[me];
 else raise exception 'Unsupported';end if;
 delete from pingme_private.alert_claims where stamped<now()-interval '10 minutes';
 insert into pingme_private.alert_claims(event) values(k) on conflict do nothing;
 if not found then return null; end if;
 select jsonb_agg(r.sealed) into result from pingme_private.ringers r
 join public.pingme_accounts a on a.pin=r.pin
 join pingme_private.devices d on d.owner_id=a.owner_id and d.sid=r.sid
 join auth.sessions s on s.id=d.sid and s.user_id=a.owner_id
 where r.pin=any(targets);
 return jsonb_build_object('targets',coalesce(result,'[]'::jsonb),'seq',row_id,'room',room_id);
end $$;

-- Operator inventory only. Never infer cancellation from absence of a post.
create view pingme_private.group_object_review as
 select o.name, case when p.id is null then 'hold_unlinked'
 when p.body='[Pesan dihapus]' then 'review_deleted' else 'retain' end as disposition
 from storage.objects o left join pingme_private.posts p on p.object_key=o.name
 where o.bucket_id='pingme-files' and o.name ~ '^PM-[A-F0-9]{12}/[a-f0-9-]{36}/[a-f0-9-]{36}$';
revoke all on pingme_private.group_object_review from public,anon,authenticated;
