-- Rebuild for NEW databases. Existing installations with the desk already
-- provisioned must reconcile migration history separately. Never replace existing data.
begin;
create table pingme_private.desk_content(id boolean primary key default true check(id),notice text not null default '', auto_reply text not null default 'Keluhan diterima. Periksa jawaban di Privasi → Layanan informasi.',faq jsonb not null default '[]',rev bigint not null default 0);
create table pingme_private.desk_tickets(id uuid primary key default gen_random_uuid(),reporter uuid not null references public.pingme_accounts(owner_id) on delete cascade,body text not null,ack text not null,created timestamptz not null default now(),answer text,answered timestamptz);
alter table pingme_private.desk_content enable row level security;
alter table pingme_private.desk_tickets enable row level security;
revoke all on pingme_private.desk_content,pingme_private.desk_tickets from public,anon,authenticated;
create unique index desk_open on pingme_private.desk_tickets(reporter) where answered is null;
create index desk_recent on pingme_private.desk_tickets(reporter,created desc);
insert into pingme_private.desk_content default values;
CREATE FUNCTION pingme_private.desk(op text, data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 me uuid:=auth.uid(); staff boolean; cfg pingme_private.desk_content%rowtype;
 msg text:=btrim(coalesce(data->>'body','')); result jsonb; rows_out jsonb;
begin
 if me is null or pingme_private.is_current() is not true then raise exception 'Inactive'; end if;
 select exists(select from pingme_private.info_desk where owner_id=me) and not exists(select from pingme_private.store_admins where owner_id=me) into staff;
 select * into strict cfg from pingme_private.desk_content;
 if op='summary' then
 return jsonb_build_object('staff',staff,'notice',cfg.notice,'rev',cfg.rev,'faq',cfg.faq);
 elsif op='report' and not staff and length(msg) between 1 and 1200 then
 if exists(select from pingme_private.desk_tickets where reporter=me and created>now()-interval '1 minute') then raise exception 'Wait'; end if;
 insert into pingme_private.desk_tickets(reporter,body,ack) values(me,msg,cfg.auto_reply);
 return 'true';
 elsif op='mine' and not staff then
 select coalesce(jsonb_agg(t order by t.created desc),'[]') into rows_out from
 (select body,ack,created,answer,answered from pingme_private.desk_tickets where reporter=me order by created desc limit 20) t;
 return rows_out;
 end if;
 if not staff then raise exception 'Forbidden'; end if;
 if op='panel' then
 select coalesce(jsonb_agg(t order by t.created),'[]') into rows_out from
 (select d.id,d.created,d.body,a.contact_pin as pin from pingme_private.desk_tickets d join public.pingme_accounts a on a.owner_id=d.reporter where answered is null order by d.created limit 50) t;
 return to_jsonb(cfg)||jsonb_build_object('tickets',rows_out,'users',(select count(*) from public.pingme_accounts),'pending',(select count(*) from pingme_private.desk_tickets where answered is null));
 elsif op='answer' and length(msg) between 1 and 1200 then
 update pingme_private.desk_tickets set answer=msg,answered=now() where id=(data->>'id')::uuid and answered is null;
 if not found then raise exception 'Closed'; end if;
 return 'true';
 elsif op='save' then
 if data->>'field'='faq' and jsonb_typeof(data->'items')='array' and jsonb_array_length(data->'items')<=20 then
 if exists(select from jsonb_array_elements(data->'items') x where coalesce(length(btrim(x->>'q')),0) not between 1 and 140 or coalesce(length(btrim(x->>'a')),0) not between 1 and 900) then raise exception 'FAQ';end if;
 select coalesce(jsonb_agg(jsonb_build_object('q',btrim(x->>'q'),'a',btrim(x->>'a')) order by n),'[]') into cfg.faq from jsonb_array_elements(data->'items') with ordinality as f(x,n);
 elsif data->>'field'='notice' and length(msg)<=800 then cfg.notice:=msg;
 elsif data->>'field'='auto_reply' and length(msg) between 1 and 500 then cfg.auto_reply:=msg;
 else raise exception 'Invalid';end if;
 update pingme_private.desk_content set notice=cfg.notice,auto_reply=cfg.auto_reply,faq=cfg.faq,rev=rev+1 where rev=(data->>'rev')::bigint and rev=cfg.rev;
 if not found then raise exception 'Refresh';end if;
 return 'true';
 end if;
 raise exception 'Invalid';
end $function$
;
CREATE FUNCTION public.pingme_desk(op text, data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select pingme_private.desk(op,data)$function$
;
revoke all on function pingme_private.desk(text,jsonb),public.pingme_desk(text,jsonb) from public,anon;
grant execute on function pingme_private.desk(text,jsonb),public.pingme_desk(text,jsonb) to authenticated;
commit;
