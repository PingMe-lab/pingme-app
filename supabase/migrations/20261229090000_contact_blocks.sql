create table pingme_private.contact_blocks(
  actor uuid not null references public.pingme_accounts(owner_id) on delete cascade,
  target uuid not null references public.pingme_accounts(owner_id) on delete cascade,
  primary key(actor,target), check(actor<>target)
);
alter table pingme_private.contact_blocks enable row level security;
revoke all on pingme_private.contact_blocks from public,anon,authenticated;

create function pingme_private.manage_blocks(op text,data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); peer uuid;
begin
  if me is null or pingme_private.is_current() is not true then raise exception 'Inactive session'; end if;
  if op='list' then
    return (select coalesce(jsonb_agg(jsonb_build_object('pin',a.pin,'number',a.contact_pin) order by a.contact_pin),'[]'::jsonb)
      from pingme_private.contact_blocks b join public.pingme_accounts a on a.owner_id=b.target where b.actor=me);
  end if;
  select owner_id into peer from public.pingme_accounts where pin=data->>'peer';
  if peer is null or peer=me then raise exception 'Invalid contact'; end if;
  if op='status' then
    return to_jsonb(exists(select from pingme_private.contact_blocks where actor=me and target=peer));
  elsif op='block' then
    insert into pingme_private.contact_blocks values(me,peer) on conflict do nothing;
  elsif op='unblock' then
    delete from pingme_private.contact_blocks where actor=me and target=peer;
  else raise exception 'Invalid operation'; end if;
  return to_jsonb(op='block');
end $$;
create function public.pingme_blocks(op text,data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select pingme_private.manage_blocks(op,data)
$$;
revoke all on function pingme_private.manage_blocks(text,jsonb),public.pingme_blocks(text,jsonb) from public,anon;
grant execute on function pingme_private.manage_blocks(text,jsonb),public.pingme_blocks(text,jsonb) to authenticated;

create function pingme_private.guard_blocks() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  -- Order columns are server-only. Direct senders cannot set them.
  if new.ad_order_id is not null or new.number_order_id is not null then return new; end if;
  if exists(select from public.pingme_accounts a,public.pingme_accounts b
     where a.pin=new.sender_pin and b.pin=new.receiver_pin and exists(
       select from pingme_private.contact_blocks x
       where (x.actor=a.owner_id and x.target=b.owner_id) or (x.actor=b.owner_id and x.target=a.owner_id)
     )) then
    raise exception using errcode='PM403',message='Delivery unavailable';
  end if;
  return new;
end $$;
revoke all on function pingme_private.guard_blocks() from public,anon,authenticated;
create trigger check_contact_blocks before insert on public.pingme_inbox
for each row execute function pingme_private.guard_blocks();
