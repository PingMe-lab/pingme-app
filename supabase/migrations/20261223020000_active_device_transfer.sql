-- Only a live source session can approve. The destination commits after local verification.
create table pingme_private.moves(
 owner_id uuid primary key references public.pingme_accounts(owner_id) on delete cascade,
 id uuid unique not null, src uuid not null, dst uuid not null,
 prev jsonb not null, candidate jsonb not null, sealed text not null,
 proof text, parcel text, rotate boolean, expires timestamptz not null
);
create table pingme_private.transitions(
 id uuid primary key, pin text not null references public.pingme_accounts(pin) on delete cascade,
 prev jsonb not null, candidate jsonb not null, proof text not null, published timestamptz default clock_timestamp()
);
create index transitions_pin on pingme_private.transitions(pin,published);
alter table pingme_private.moves enable row level security;
alter table pingme_private.transitions enable row level security;
revoke all on pingme_private.moves,pingme_private.transitions from public,anon,authenticated;
alter table pingme_private.devices add column last_move uuid;
create function public.pingme_handoff(op text,data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); s uuid:=(auth.jwt()->>'session_id')::uuid; started timestamptz;
 me text; d pingme_private.devices%rowtype; r pingme_private.moves%rowtype;
 k jsonb:=data->'candidate'; oldkey jsonb; field text; ident uuid:=(data->>'id')::uuid;
begin
 select a.created_at into strict started from auth.sessions a join auth.users b on b.id=a.user_id
 where a.user_id=u and a.id=s and b.email_confirmed_at is not null;
 if op='receipt' and pingme_private.is_current() then return to_jsonb(exists(select from pingme_private.devices where owner_id=u and sid=s and last_move=ident));end if;
 if op='chain' and pingme_private.is_current() then
   return (select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'prev',t.prev,'candidate',t.candidate,'proof',t.proof) order by t.published),'[]'::jsonb)
    from pingme_private.transitions t where t.pin=data->>'pin');
 end if;
 select pin into strict me from public.pingme_accounts where owner_id=u for update;
 select * into strict d from pingme_private.devices where owner_id=u for update;
 select bundle into strict oldkey from pingme_private.device_keys where pin=me for update;
 if s<>d.sid and (started<=d.claimed or started<clock_timestamp()-interval '15 minutes'
   or not coalesce((auth.jwt()->'amr') @> '[{"method":"password"}]'::jsonb,false)) then raise exception 'Sign in again';end if;
 delete from pingme_private.moves where expires<=clock_timestamp() or (owner_id=u and (src<>d.sid or prev<>oldkey));
 if op='start' and s<>d.sid then
   if jsonb_typeof(k) is distinct from 'object' or k-'ex'-'sig'<>'{}'::jsonb or
     coalesce(length(data->>'sealed'),0) not between 80 and 1000 then raise exception 'Invalid';end if;
   foreach field in array array['ex','sig'] loop
    if jsonb_typeof(k->field) is distinct from 'string' or k->>field !~ '^B[A-Za-z0-9_-]{86}$'
     or k->>field=oldkey->>field then raise exception 'Invalid key';end if;
   end loop;
   delete from pingme_private.moves where owner_id=u and dst=s and proof is null;
   insert into pingme_private.moves(owner_id,id,src,dst,prev,candidate,sealed,expires)
   values(u,ident,d.sid,s,oldkey,k,data->>'sealed',least(started+interval '15 minutes',clock_timestamp()+interval '10 minutes'));
   return oldkey;
 end if;
 select * into r from pingme_private.moves where owner_id=u and s in(src,dst) and expires>clock_timestamp() for update;
 if not found then return 'null'::jsonb;end if;
 if op='pending' and r.src=s then
   return jsonb_build_object('id',r.id,'candidate',r.candidate,'prev',r.prev,'approved',r.proof is not null);
 end if;
 if ident is distinct from r.id then raise exception 'Request changed';end if;
 if op='cancel' then
   delete from pingme_private.moves where owner_id=u;return 'true';
 elsif op='approve' and r.src=s and r.proof is null
   and length(data->>'proof') between 100 and 2048 and length(data->>'parcel') between 100 and 12582912
   and jsonb_typeof(data->'rotate')='boolean' then
   update pingme_private.moves set proof=data->>'proof',parcel=data->>'parcel',rotate=(data->>'rotate')::boolean where owner_id=u;
   return 'true';
 elsif op='collect' and r.dst=s then
   return jsonb_build_object('proof',r.proof,'parcel',r.parcel,'rotate',r.rotate);
 elsif op='finish' and s=r.dst and r.proof is not null and r.proof=data->>'proof'
   and exists(select 1 from auth.sessions where id=r.src and user_id=u) then
   if r.rotate then
     insert into pingme_private.backup_envelopes(id,owner_id,sealed) values(r.id,u,r.sealed);
     insert into pingme_private.transitions(id,pin,prev,candidate,proof) values(r.id,me,r.prev,r.candidate,r.proof);
     update pingme_private.device_keys set bundle=r.candidate,created=now() where pin=me;
   end if;
   update pingme_private.devices set last_move=r.id,sid=s,claimed=clock_timestamp() where owner_id=u;
   delete from pingme_private.moves where owner_id=u;return 'true';
 end if;
 raise exception 'Invalid request';
end $$;
revoke all on function public.pingme_handoff(text,jsonb) from public,anon;
grant execute on function public.pingme_handoff(text,jsonb) to authenticated;
