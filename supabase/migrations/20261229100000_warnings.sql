create table pingme_private.warning_cases(
 ticket uuid primary key references pingme_private.desk_tickets(id) on delete cascade,
 target uuid not null references public.pingme_accounts(owner_id) on delete cascade,
 issued timestamptz, issuer uuid, reason text check(reason in ('spam','fraud','abuse')),
 seen timestamptz, appeal text, appealed timestamptz,
 decision text check(decision in ('withdraw','keep')), reviewed timestamptz, reviewer uuid
);
create index warning_target on pingme_private.warning_cases(target,issued desc);
alter table pingme_private.warning_cases enable row level security;
revoke all on pingme_private.warning_cases from public,anon,authenticated;

create function pingme_private.warnings(op text,data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); mine text; peer text; dest uuid; ref uuid:=(data->>'ticket')::uuid;
 msg text:=btrim(data->>'body'); result jsonb; mid bigint:=(data->>'message')::bigint;
begin
 if me is null or pingme_private.is_current() is not true then raise exception 'Inactive'; end if;
 select pin into strict mine from public.pingme_accounts where owner_id=me;
 if op='report' then
   perform pingme_private.desk('report',jsonb_build_object('body',msg));
   if data->>'kind'='dm' then
     select sender_pin into peer from public.pingme_inbox where id=mid and receiver_pin=mine
       and ad_order_id is null and number_order_id is null and text !~ '^__[A-Z0-9_]+__$';
   elsif data->>'kind'='group' then
     select p.author into peer from pingme_private.posts p join pingme_private.rooms r on r.id=p.room
       where p.id=mid and mine=any(r.members);
   end if;
   if peer<>mine and peer=data->>'peer' then
     insert into pingme_private.warning_cases(ticket,target)
       select t.id,a.owner_id from pingme_private.desk_tickets t,public.pingme_accounts a
       where t.reporter=me and t.answered is null and a.pin=peer;
   end if;
   return 'true';
 elsif op='count' then
   return to_jsonb((select count(*) from pingme_private.warning_cases where target=me and issued is not null and seen is null));
 elsif op='mine' then
   select coalesce(jsonb_agg(q order by q.issued desc),'[]') into result from
   (select ticket,reason,issued,seen,appealed,decision,reviewed from pingme_private.warning_cases
    where target=me and issued is not null order by seen nulls first,issued desc limit 50) q;
   return result;
 elsif op='seen' then
   update pingme_private.warning_cases set seen=now() where ticket=ref and target=me and issued is not null;
 elsif op='appeal' and length(msg) between 1 and 600 then
   update pingme_private.warning_cases set appeal=msg,appealed=now(),seen=now()
     where ticket=ref and target=me and issued is not null and appealed is null;
 else
   if not exists(select from pingme_private.info_desk where owner_id=me)
      or exists(select from pingme_private.store_admins where owner_id=me) then raise exception 'Forbidden'; end if;
   if op='check' then
     select jsonb_build_object('number',a.contact_pin,'issued',c.issued) into result
       from pingme_private.warning_cases c join public.pingme_accounts a on a.owner_id=c.target
       join pingme_private.desk_tickets t on t.id=c.ticket
       where c.ticket=ref and t.answered is null and c.target<>me;
     return result;
   elsif op='issue' and data->>'reason' in ('spam','fraud','abuse') then
     perform 1 from pingme_private.desk_tickets where id=ref and answered is null for update;
     if not found then raise exception 'Closed'; end if;
     select target into strict dest from pingme_private.warning_cases where ticket=ref and target<>me;
     perform 1 from public.pingme_accounts where owner_id=dest and contact_pin=data->>'number' for update;
     if not found or exists(select from pingme_private.warning_cases where target=dest and issued>now()-interval '24 hours')
        then raise exception 'Check case'; end if;
     update pingme_private.warning_cases set issued=now(),issuer=me,reason=data->>'reason'
       where ticket=ref and issued is null;
   elsif op='reviews' then
     select coalesce(jsonb_agg(q order by q.appealed),'[]') into result from
     (select c.ticket,c.reason,c.issued,c.appeal,c.appealed,t.body from pingme_private.warning_cases c
       join pingme_private.desk_tickets t on t.id=c.ticket
       where c.appealed is not null and c.decision is null and c.target<>me order by c.appealed limit 50) q;
     return result;
   elsif op='review' and data->>'decision' in ('withdraw','keep') then
     update pingme_private.warning_cases set decision=data->>'decision',reviewed=now(),reviewer=me,seen=null
       where ticket=ref and target<>me and appealed is not null and decision is null;
   else raise exception 'Invalid operation'; end if;
 end if;
 if not found then raise exception 'Unavailable'; end if;
 return 'true';
end $$;
create function public.pingme_warnings(op text,data jsonb) returns jsonb
language sql security invoker set search_path='' as $$select pingme_private.warnings(op,data)$$;
revoke all on function pingme_private.warnings(text,jsonb),public.pingme_warnings(text,jsonb) from public,anon;
grant execute on function pingme_private.warnings(text,jsonb),public.pingme_warnings(text,jsonb) to authenticated;
