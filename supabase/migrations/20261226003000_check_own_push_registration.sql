create function pingme_private.has_current_ringer() returns boolean
language sql stable security definer set search_path='' as $$
 select pingme_private.is_current() and exists(
   select 1 from pingme_private.ringers r join public.pingme_accounts a on a.pin=r.pin
   where a.owner_id=auth.uid() and r.sid=(auth.jwt()->>'session_id')::uuid and r.sealed is not null
 )
$$;
revoke all on function pingme_private.has_current_ringer() from public, anon;
grant execute on function pingme_private.has_current_ringer() to authenticated;
create function public.pingme_push_ready() returns boolean
language sql stable security invoker set search_path='' as $$
 select pingme_private.has_current_ringer()
$$;
revoke all on function public.pingme_push_ready() from public, anon;
grant execute on function public.pingme_push_ready() to authenticated;
