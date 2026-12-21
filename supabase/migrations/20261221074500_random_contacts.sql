-- Contact numbers are public identifiers. Keep the existing unique index and
-- serialize allocations with the number reservation/approval RPC.
create or replace function pingme_private.set_number() returns trigger
language plpgsql security definer set search_path='' as $$
declare candidate text; start_at integer;
begin
 perform pg_advisory_xact_lock(711216);
 for attempt in 1..40 loop
  start_at:=100000+((('x'||left(gen_random_uuid()::text,8))::bit(32)::bigint)%900000)::integer;
  candidate:=start_at::text;
  if start_at>100003
   and not exists(select from public.pingme_accounts a where a.contact_pin=candidate)
   and not exists(select from pingme_private.retired_numbers n where n.code=candidate)
   and not exists(select from pingme_private.number_orders n where n.code=candidate and (n.stage='pending' or (n.stage='reserved' and n.deadline>now())))
  then new.contact_pin:=candidate;return new;end if;
 end loop;
 select s.code into candidate from (
   select (100000+((start_at-100000+i)%900000))::text code from generate_series(1,900000) i
 ) s where s.code>'100003'
   and not exists(select from public.pingme_accounts a where a.contact_pin=s.code)
   and not exists(select from pingme_private.retired_numbers n where n.code=s.code)
   and not exists(select from pingme_private.number_orders n where n.code=s.code and (n.stage='pending' or (n.stage='reserved' and n.deadline>now())))
 limit 1;
 if candidate is null then raise exception 'No free contact number';end if;
 new.contact_pin:=candidate;return new;
end $$;

create function pingme_private.retire_contact() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(711216);
 insert into pingme_private.retired_numbers(code) values(old.contact_pin) on conflict do nothing;
 return old;
end $$;
revoke all on function pingme_private.retire_contact() from public,anon,authenticated;
create trigger retire_contact_number after delete on public.pingme_accounts
 for each row execute function pingme_private.retire_contact();
