-- Keep historical routing keys and foreign keys. Publish a separate permanent contact number.
create sequence pingme_private.contact_number minvalue 100000 maxvalue 999999 no cycle;
alter table public.pingme_accounts add column contact_pin text unique not null
  default nextval('pingme_private.contact_number')::text check (contact_pin ~ '^[0-9]{6}$');
alter table public.pingme_accounts alter column contact_pin drop default;
create function pingme_private.set_number() returns trigger language plpgsql security definer set search_path='' as $$
begin
 new.contact_pin:=nextval('pingme_private.contact_number')::text;
 return new;
end $$;
revoke all on function pingme_private.set_number() from public,anon,authenticated;
create trigger set_number before insert on public.pingme_accounts for each row execute function pingme_private.set_number();

create table pingme_private.devices (
  owner_id uuid primary key references public.pingme_accounts(owner_id) on delete cascade,
  sid uuid not null unique,
  claimed timestamptz not null default clock_timestamp()
);
alter table pingme_private.devices enable row level security;
revoke all on pingme_private.devices from public,anon,authenticated;
insert into pingme_private.devices(owner_id,sid)
 select distinct on (s.user_id) s.user_id,s.id from auth.sessions s
 join public.pingme_accounts a on a.owner_id=s.user_id
 order by s.user_id,s.created_at desc,s.id;

create function pingme_private.is_current() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from pingme_private.devices d join auth.sessions s
  on s.user_id=d.owner_id and s.id=d.sid
  where d.owner_id=auth.uid() and d.sid=(auth.jwt()->>'session_id')::uuid)
$$;
create function pingme_private.activate(take_over boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); sid_new uuid:=(auth.jwt()->>'session_id')::uuid;
  started timestamptz; current_device pingme_private.devices%rowtype;
begin
  select s.created_at into started from auth.sessions s join auth.users a on a.id=s.user_id
   where s.id=sid_new and s.user_id=u and a.email_confirmed_at is not null;
  if started is null then return false; end if;
  perform 1 from public.pingme_accounts where owner_id=u for update;
  if not found then return false; end if;
  select * into current_device from pingme_private.devices where owner_id=u;
  if not found then
    insert into pingme_private.devices(owner_id,sid) values(u,sid_new);
    return true;
  end if;
  if current_device.sid=sid_new then return true; end if;
  if not coalesce(take_over,false) or started<=current_device.claimed
    or started<clock_timestamp()-interval '2 minutes'
    or not coalesce((auth.jwt()->'amr') @> '[{"method":"password"}]'::jsonb,false)
    then return false; end if;
  update pingme_private.devices set sid=sid_new,claimed=clock_timestamp() where owner_id=u;
  return true;
end $$;
create function pingme_private.find_contact(code text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('pin',pin,'contact_pin',contact_pin) from public.pingme_accounts
 where (contact_pin=code or pin=code) and pingme_private.is_current()
$$;
revoke all on function pingme_private.is_current(),pingme_private.activate(boolean),pingme_private.find_contact(text) from public,anon;
grant usage on schema pingme_private to authenticated;
grant execute on function pingme_private.is_current(),pingme_private.activate(boolean),pingme_private.find_contact(text) to authenticated;
create function public.pingme_activate(take_over boolean default false) returns boolean
language sql security invoker set search_path='' as $$ select pingme_private.activate(take_over) $$;
create function public.pingme_current() returns boolean
language sql stable security invoker set search_path='' as $$ select pingme_private.is_current() $$;
create function public.pingme_contact(code text) returns jsonb
language sql stable security invoker set search_path='' as $$ select pingme_private.find_contact(code) $$;
revoke all on function public.pingme_activate(boolean),public.pingme_current(),public.pingme_contact(text) from public,anon;
grant execute on function public.pingme_activate(boolean),public.pingme_current(),public.pingme_contact(text) to authenticated;
create policy require_device on public.pingme_inbox as restrictive for all to authenticated
 using ((select pingme_private.is_current())) with check ((select pingme_private.is_current()));
