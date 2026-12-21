create table pingme_private.help_requests(
 owner_id uuid primary key references auth.users(id) on delete cascade,
 ticket uuid unique not null default gen_random_uuid(),sent timestamptz not null default now(),done boolean not null default false);
alter table pingme_private.help_requests enable row level security;
revoke all on pingme_private.help_requests from public,anon,authenticated;
create function public.pingme_request_help(address text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if length(btrim(address)) between 3 and 320 then
  insert into pingme_private.help_requests as q(owner_id)
   select u.id from auth.users u join public.pingme_accounts a on a.owner_id=u.id where lower(u.email)=lower(btrim(address)) and u.email_confirmed_at is not null and u.deleted_at is null
   on conflict(owner_id) do update set ticket=gen_random_uuid(),sent=now(),done=false
   where (q.done and q.sent<now()-interval '15 minutes') or q.sent<now()-interval '24 hours';
 end if;
 return true;
end $$;
revoke all on function public.pingme_request_help(text) from public;
grant execute on function public.pingme_request_help(text) to anon,authenticated;
create function public.pingme_help_admin(op text,data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if pingme_private.is_current() is not true or not exists(select from pingme_private.store_admins where owner_id=auth.uid()) then raise exception 'Forbidden';end if;
 if op='count' then
  return (select to_jsonb(count(*)) from pingme_private.help_requests where not done and sent>now()-interval '24 hours');
 elsif op='list' then
  select coalesce(jsonb_agg(jsonb_build_object('id',q.ticket,'pin',a.contact_pin,'email',u.email,'time',q.sent) order by q.sent),'[]') into result
   from pingme_private.help_requests q join auth.users u on u.id=q.owner_id join public.pingme_accounts a on a.owner_id=u.id
   where not q.done and q.sent>now()-interval '24 hours' and u.email_confirmed_at is not null and u.deleted_at is null;
  return result;
 elsif op='done' then
  update pingme_private.help_requests set done=true where ticket=(data->>'id')::uuid and not done;
  return to_jsonb(found);
 end if;
 raise exception 'Operation';
end $$;
revoke all on function public.pingme_help_admin(text,jsonb) from public,anon;
grant execute on function public.pingme_help_admin(text,jsonb) to authenticated;
