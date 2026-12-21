-- Admin grants only. A permit applies to one owner, one old public key and a new login.
create table pingme_private.key_renewal(
 owner_id uuid primary key references public.pingme_accounts(owner_id) on delete cascade,
 old_bundle jsonb not null,
 issued timestamptz not null default now(),
 expires timestamptz not null default (now()+interval '48 hours'),
 used timestamptz
);
alter table pingme_private.key_renewal enable row level security;
revoke all on pingme_private.key_renewal from public,anon,authenticated;
create function public.pingme_renew_key(op text,data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me text; permit pingme_private.key_renewal%rowtype; k jsonb:=data->'bundle'; field text;
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive';end if;
 select pin into strict me from public.pingme_accounts where owner_id=auth.uid();
 select * into permit from pingme_private.key_renewal
 where owner_id=auth.uid() and used is null and expires>clock_timestamp() for update;
 if not found or not exists(select 1 from pingme_private.device_keys where pin=me and bundle=permit.old_bundle)
 then return 'false';end if;
 if not exists(select 1 from auth.sessions s where s.user_id=auth.uid() and s.id=(auth.jwt()->>'session_id')::uuid
   and s.created_at>=permit.issued and s.created_at>now()-interval '30 minutes')
 then return 'false';end if;
 if op='available' then return 'true';end if;
 if op is distinct from 'replace' or data->'previous' is distinct from permit.old_bundle
   or jsonb_typeof(k) is distinct from 'object' or k-'ex'-'sig'<>'{}'::jsonb then raise exception 'Invalid replacement';end if;
 foreach field in array array['ex','sig'] loop
  if jsonb_typeof(k->field) is distinct from 'string' or k->>field !~ '^B[A-Za-z0-9_-]{86}$'
    or k->>field=permit.old_bundle->>field then raise exception 'Bad key';end if;
 end loop;
 update pingme_private.device_keys set bundle=k,created=now() where pin=me and bundle=permit.old_bundle;
 if not found then raise exception 'Key changed';end if;
 update pingme_private.key_renewal set used=now() where owner_id=auth.uid();
 return 'true';
end $$;
revoke all on function public.pingme_renew_key(text,jsonb) from public,anon;
grant execute on function public.pingme_renew_key(text,jsonb) to authenticated;
