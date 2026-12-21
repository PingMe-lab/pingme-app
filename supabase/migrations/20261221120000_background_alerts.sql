-- Short-lived replay protection. No message bodies, subscriptions or caller names here.
create table pingme_private.alert_claims(event text primary key, stamped timestamptz not null default now());
alter table pingme_private.alert_claims enable row level security;
revoke all on pingme_private.alert_claims from public,anon,authenticated;
create index alert_claims_time on pingme_private.alert_claims(stamped);
create function pingme_private.alert(op text,data jsonb) returns jsonb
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
   select p.id,array_remove(g.members,me) into row_id,targets from pingme_private.rooms g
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
revoke all on function pingme_private.alert(text,jsonb) from public,anon;
grant execute on function pingme_private.alert(text,jsonb) to authenticated;
create function public.pingme_alert(op text,data jsonb) returns jsonb language sql security invoker set search_path='' as $$select pingme_private.alert(op,data)$$;
revoke all on function public.pingme_alert(text,jsonb) from public,anon;
grant execute on function public.pingme_alert(text,jsonb) to authenticated;
