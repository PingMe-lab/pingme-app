-- Additive only. No ownership can be inferred from a legacy device PIN.
create table public.pingme_accounts (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  pin text unique not null default ('PM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''),1,12))),
  created_at timestamptz not null default now()
);
create table public.pingme_inbox (
  id bigint generated always as identity primary key,
  sender_pin text not null references public.pingme_accounts(pin) on delete cascade,
  receiver_pin text not null references public.pingme_accounts(pin) on delete cascade,
  sender_name text not null check (length(sender_name) between 1 and 120),
  text text not null check (octet_length(text) <= 64000),
  is_ping boolean not null default false,
  extra_html text check (octet_length(extra_html) <= 10485760),
  created_at timestamptz not null default now(),
  check (sender_pin <> receiver_pin)
);
create index pingme_receiver_page on public.pingme_inbox(receiver_pin,id);
create index pingme_sender on public.pingme_inbox(sender_pin);
alter table public.pingme_accounts enable row level security;
alter table public.pingme_inbox enable row level security;
revoke all on public.pingme_accounts,public.pingme_inbox from public,anon,authenticated;
grant select,insert(owner_id) on public.pingme_accounts to authenticated;
grant select,insert(sender_pin,receiver_pin,sender_name,text,is_ping,extra_html)
  on public.pingme_inbox to authenticated;
create policy own_profile on public.pingme_accounts for select to authenticated
  using (owner_id = (select auth.uid()));
create policy register_self on public.pingme_accounts for insert to authenticated
  with check (owner_id = (select auth.uid()) and coalesce((select auth.jwt())->>'email','') <> '');
create policy own_inbox on public.pingme_inbox for select to authenticated
  using (receiver_pin = (select pin from public.pingme_accounts where owner_id = (select auth.uid()))
     and (text <> '__CALL_SIGNAL__' or created_at > now() - interval '90 seconds'));
create policy own_sender on public.pingme_inbox for insert to authenticated
  with check (sender_pin = (select pin from public.pingme_accounts where owner_id = (select auth.uid())));

-- Confirm the email in Auth itself. A client-supplied address or an old token
-- alone must not register a PIN. No auth.users fields are returned to clients.
create schema if not exists pingme_private;
revoke all on schema pingme_private from public,anon,authenticated;
create function pingme_private.require_confirmed_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_id is distinct from auth.uid() or not exists (
    select 1 from auth.users u
    where u.id = new.owner_id and u.email_confirmed_at is not null
      and lower(u.email) = lower(auth.jwt()->>'email')
  ) then
    raise insufficient_privilege using message = 'Confirmed email required';
  end if;
  return new;
end;
$$;
revoke all on function pingme_private.require_confirmed_owner() from public,anon,authenticated;
create trigger require_confirmed_owner before insert on public.pingme_accounts
  for each row execute function pingme_private.require_confirmed_owner();
