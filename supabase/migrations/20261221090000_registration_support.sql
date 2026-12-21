-- Existing tickets retain their account FK. Never give anonymous callers a lookup oracle.
create table pingme_private.registration_help(
 address text primary key, ticket uuid unique not null default gen_random_uuid(),
 sent timestamptz not null default now());
alter table pingme_private.registration_help enable row level security;
revoke all on pingme_private.registration_help from public,anon,authenticated;

create or replace function public.pingme_request_help(address text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if length(btrim(address)) between 3 and 254 then
  insert into pingme_private.help_requests as q(owner_id)
   select u.id from auth.users u where lower(u.email)=lower(btrim(address)) and u.deleted_at is null and u.is_anonymous is not true
   on conflict(owner_id) do update set ticket=gen_random_uuid(),sent=now(),done=false
   where (q.done and q.sent<now()-interval '15 minutes') or q.sent<now()-interval '24 hours';
 end if;
 return true;
end $$;

create function public.pingme_contact_admin(address text) returns boolean
language plpgsql security definer set search_path='' as $$
declare mail text:=lower(btrim(address));
begin
 if mail is null or length(mail)>254 or mail !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then raise exception 'Invalid address';end if;
 perform pg_advisory_xact_lock(711224);
 delete from pingme_private.registration_help r where r.sent<now()-interval '24 hours';
 if exists(select from auth.users u where lower(u.email)=mail and u.deleted_at is null) then
   delete from pingme_private.registration_help r where r.address=mail;
   perform public.pingme_request_help(mail);
 elsif (select count(*) from pingme_private.registration_help)<100 or exists(select from pingme_private.registration_help r where r.address=mail) then
   insert into pingme_private.registration_help(address) values(mail) on conflict do nothing;
 else raise exception 'Help queue busy';
 end if;
 return true;
end $$;
revoke all on function public.pingme_contact_admin(text) from public;
grant execute on function public.pingme_contact_admin(text) to anon,authenticated;

create or replace function public.pingme_help_admin(op text,data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if pingme_private.is_current() is not true or not exists(select from pingme_private.store_admins where owner_id=auth.uid()) then raise exception 'Forbidden';end if;
 if op='done' then
   delete from pingme_private.registration_help where ticket=(data->>'id')::uuid;
   if found then return 'true'::jsonb;end if;
   update pingme_private.help_requests set done=true where ticket=(data->>'id')::uuid and not done;
   return to_jsonb(found);
 end if;
 if op not in ('list','count') then raise exception 'Operation';end if;
 delete from pingme_private.registration_help where sent<now()-interval '24 hours';
 with active as (
   select q.ticket,q.sent,a.contact_pin pin,u.email::text email,case when u.email_confirmed_at is null then 'confirm' else 'recover' end kind
   from pingme_private.help_requests q join auth.users u on u.id=q.owner_id left join public.pingme_accounts a on a.owner_id=u.id
   where not q.done and q.sent>now()-interval '24 hours' and u.deleted_at is null
   union all
   select r.ticket,r.sent,null,r.address,'signup' from pingme_private.registration_help r
 )
 select case when op='count' then to_jsonb(count(*)) else coalesce(jsonb_agg(jsonb_build_object('id',ticket,'pin',pin,'email',email,'time',sent,'kind',kind) order by sent desc),'[]') end into result from active;
 return result;
end $$;
