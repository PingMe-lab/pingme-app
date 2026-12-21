-- Only public keys, never recovery material.
create table pingme_private.device_keys(
 pin text primary key references public.pingme_accounts(pin) on delete cascade,
 bundle jsonb not null check(octet_length(bundle::text)<1024), created timestamptz default now());
create table pingme_private.secure_threads(id text primary key,created timestamptz default now());
alter table pingme_private.device_keys enable row level security;
alter table pingme_private.secure_threads enable row level security;
revoke all on pingme_private.device_keys,pingme_private.secure_threads from public,anon,authenticated;

create function public.pingme_secure(op text,data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me text; peer text:=data->>'peer'; target text; peers text[]; keys_found jsonb; k jsonb:=data->'bundle'; who text;
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive';end if;
 select pin into strict me from public.pingme_accounts where owner_id=auth.uid();
 if op='register' then
  if k is null or jsonb_typeof(k)<>'object' or k - 'ex' - 'sig' <> '{}'::jsonb then raise exception 'Public key required';end if;
  foreach who in array array['ex','sig'] loop
   if coalesce(k->>who,'') !~ '^[A-Za-z0-9_-]{87}$' then raise exception 'Bad key';end if;
  end loop;
  insert into pingme_private.device_keys(pin,bundle) values(me,k) on conflict(pin) do nothing;
  if not exists(select from pingme_private.device_keys where pin=me and bundle=k) then raise exception 'Restore required';end if;
  return 'true';
 elsif op='key' then
  return coalesce((select bundle from pingme_private.device_keys where pin=coalesce(peer,me)),'null'::jsonb);
 elsif op not in ('status','lock') then raise exception 'Invalid';end if;
 if data ? 'room' then
  select id::text,members into strict target,peers from pingme_private.rooms
   where id=(data->>'room')::uuid and me=any(members) and (op='status' or me=any(admins)) for share;
 else
  if me=peer or not exists(select from public.pingme_accounts where pin=peer) then raise exception 'Bad peer';end if;
  target:=least(me,peer)||':'||greatest(me,peer);peers:=array[me,peer];
 end if;
 select coalesce(jsonb_object_agg(pin,bundle),'{}') into keys_found from pingme_private.device_keys where pin=any(peers);
 if op='lock' then
  if not keys_found ?& peers then raise exception 'Keys missing';end if;
  insert into pingme_private.secure_threads(id) values(target) on conflict do nothing;
 end if;
 return jsonb_build_object('target',target,'members',peers,'keys',keys_found,'locked',exists(select from pingme_private.secure_threads where id=target));
end $$;
revoke all on function public.pingme_secure(text,jsonb) from public,anon;
grant execute on function public.pingme_secure(text,jsonb) to authenticated;

-- Prevent older clients from posting unencrypted chat to a locked room.
create function pingme_private.guard_secure() returns trigger language plpgsql security definer set search_path='' as $$
declare target text; content text; actual text[]; expected text[];
begin
 if tg_table_name='pingme_inbox' then
  target:=least(new.sender_pin,new.receiver_pin)||':'||greatest(new.sender_pin,new.receiver_pin);
  content:=new.text;
  if new.ad_order_id is not null or new.number_order_id is not null or content in ('__CALL_SIGNAL__','__RECEIPT_READ__','__CHANGE__','__REMOVED__') then return new;end if;
  if exists(select from pingme_private.secure_threads where id=target) and (left(content,4)<>'P22.' or new.extra_html is not null) then raise exception 'Secure chat required';end if;
 else
  target:=new.room::text;content:=new.body;
  if tg_op='UPDATE' and content='[Pesan dihapus]' then return new;end if;
  if exists(select from pingme_private.secure_threads where id=target) then
   if left(content,4)<>'P22.' or new.attachment is not null or new.quote<>'' then raise exception 'Secure group required';end if;
   select array_agg(v->'header'->>'kid' order by v->'header'->>'kid') into actual
    from jsonb_array_elements(substring(content from 5)::jsonb->'recipients') v;
   select array_agg(member order by member) into expected
    from pingme_private.rooms r,unnest(r.members) as member where r.id=new.room;
   if actual is distinct from expected then raise exception 'Membership changed';end if;
  end if;
 end if;
 return new;
end $$;
revoke all on function pingme_private.guard_secure() from public,anon,authenticated;
create trigger require_secure_dm before insert or update of text on public.pingme_inbox for each row execute function pingme_private.guard_secure();
create trigger require_secure_group before insert or update of body on pingme_private.posts for each row execute function pingme_private.guard_secure();

create function pingme_private.require_member_keys() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.members is distinct from old.members and exists(select from pingme_private.secure_threads where id=new.id::text)
  and exists(select from unnest(new.members) member where not exists(select from pingme_private.device_keys where pin=member))
 then raise exception 'Member needs key';end if;
 return new;
end $$;
revoke all on function pingme_private.require_member_keys() from public,anon,authenticated;
create trigger secure_members before update of members on pingme_private.rooms for each row execute function pingme_private.require_member_keys();
