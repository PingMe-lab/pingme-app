-- Local contract checks on dummy data only. No Supabase or HTTP endpoint.
begin;
do $$begin if current_database()<>'pm_disposable' then raise exception 'Local test only'; end if; end$$;
select 'AUDITVER '||id||' '||fingerprint from (select n.nspname||'.'||p.proname as id, md5(p.prosrc) as fingerprint from pg_proc p join pg_namespace n on n.oid=p.pronamespace where (n.nspname='public' and p.proname in ('pingme_desk','pingme_sent_page','pingme_channel','pingme_current','pingme_alert','pingme_store','pingme_chat','pingme_activate')) or (n.nspname='pingme_private' and p.proname in ('chat','alert','shop','is_current','room_file','activate','find_contact','guard_secure')) order by 1) k;
create function pg_temp.check_result(ok boolean,label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'Mismatch %',label; end if; raise notice 'PASS %',label; end$$;
create function pg_temp.actor(n int) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims',json_build_object('sub',md5('actor'||n)::uuid,'email',n||'@example.invalid','session_id',md5('sid'||n)::uuid,'role','authenticated')::text,true);end$$;
insert into auth.users(id,email,email_confirmed_at) select md5('actor'||n)::uuid,n||'@example.invalid',now() from generate_series(1,3) n;
insert into auth.sessions(id,user_id) select md5('sid'||n)::uuid,md5('actor'||n)::uuid from generate_series(1,3) n;
set local role authenticated;
do $$declare p text;begin
for n in 1..3 loop
 perform pg_temp.actor(n);
 insert into public.pingme_accounts(owner_id) values(auth.uid()) returning pin into p;
 perform set_config('fixture.p'||n,p,true);
 perform pg_temp.check_result(public.pingme_activate(false),'activate '||n);
 perform public.pingme_chat('subscribe',jsonb_build_object('sealed',repeat(n::text,48)));
end loop;
end$$;
reset role;
insert into pingme_private.store_admins values(md5('actor1')::uuid);
insert into pingme_private.info_desk values('PingMe',md5('actor2')::uuid);
set local role authenticated;
do $$declare
 a text:=current_setting('fixture.p1');b text:=current_setting('fixture.p2');c text:=current_setting('fixture.p3');
 peer text; key1 uuid; path text; doc bytea; r jsonb; g text; channel text; denied boolean;
begin
 perform pg_temp.check_result(a<>b and a<>c and b<>c,'distinct accounts');
 for i in 2..3 loop
   perform pg_temp.actor(1);
   peer:=current_setting('fixture.p'||i); key1:=gen_random_uuid();
   path:=a||'/'||peer||'/'||gen_random_uuid();doc:=convert_to('sample-'||i,'UTF8');
   insert into storage.objects values('pingme-files',path,doc);
   insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text,client_key,extra_html)
    values(a,peer,'A','sample',key1,jsonb_build_object('path',path)::text);
   denied:=false;
   begin
    insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text,client_key,extra_html)
    values(a,peer,'A','sample',key1,jsonb_build_object('path',path)::text);
   exception when unique_violation then denied:=true; end;
   perform pg_temp.check_result(denied,'duplicate message key rejected '||i);
   perform pg_temp.check_result((select count(*)=1 from public.pingme_sent_page(peer,0) where client_key=key1 and meta::jsonb->>'path'=path),'sent history '||i);
   r:=public.pingme_alert('message',jsonb_build_object('peer',peer,'key',key1));
   perform pg_temp.check_result(r->'targets'=jsonb_build_array(repeat(i::text,48)),'exact push target '||i);
   perform pg_temp.check_result(public.pingme_alert('message',jsonb_build_object('peer',peer,'key',key1)) is null,'no duplicate push '||i);
   perform pg_temp.actor(i);
   perform pg_temp.check_result((select count(*)=1 from public.pingme_inbox where client_key=key1 and receiver_pin=peer and extra_html::jsonb->>'path'=path) and (select count(*)=1 from storage.objects where name=path and fixture=doc),'recipient row and bytes '||i);
   perform pg_temp.actor(5-i);
   perform pg_temp.check_result(not exists(select from public.pingme_inbox where client_key=key1) and not exists(select from storage.objects where name=path),'other account stays separate '||i);
 end loop;
 -- Replay native call signal ordering with synthetic data before locking chats.
 for j in 1..4 loop
   perform pg_temp.actor(1);
   peer:=case when j<3 then b else c end;
   key1:=gen_random_uuid();
   insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text,client_key,extra_html)
    values(a,peer,'A','__CALL_SIGNAL__',gen_random_uuid(),'{"id":"'||key1||'","mode":"voice","action":"offer","description":{}}');
   perform pg_temp.check_result(public.pingme_alert('missed',jsonb_build_object('peer',peer,'call',key1)) is null,'ongoing call is not missed '||j);
   if j in (2,4) then
     perform pg_temp.actor(case when j=2 then 2 else 3 end);
     insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text,client_key,extra_html)
     values(peer,a,'Peer','__CALL_SIGNAL__',gen_random_uuid(),'{"id":"'||key1||'","mode":"voice","action":"'||case when j=2 then 'answer' else 'busy' end||'"}');
   end if;
   perform pg_temp.actor(1);
   insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text,client_key,extra_html)
   values(a,peer,'A','__CALL_SIGNAL__',gen_random_uuid(),'{"id":"'||key1||'","mode":"voice","action":"end"}');
   r:=public.pingme_alert('missed',jsonb_build_object('peer',peer,'call',key1));
   if j in (2,4) then
    perform pg_temp.check_result(r is null,'answer or busy suppresses missed alert '||j);
   else
    perform pg_temp.check_result(r->'targets'=jsonb_build_array(repeat(case when peer=b then '2' else '3' end,48)),'only called account gets missed alert '||j);
    perform pg_temp.check_result(public.pingme_alert('missed',jsonb_build_object('peer',peer,'call',key1)) is null,'no duplicate missed alert '||j);
   end if;
 end loop;
 perform pg_temp.actor(1);
 g:=public.pingme_chat('create',jsonb_build_object('text','Test','members',jsonb_build_array(b,c)))#>>'{}';
 perform pg_temp.actor(3);
 perform pg_temp.check_result(jsonb_array_length(public.pingme_chat('sync','{}'))=1,'C initially in group');
 perform pg_temp.actor(1);
 perform public.pingme_chat('remove',jsonb_build_object('room',g,'peer',c));
 path:=a||'/'||g||'/'||gen_random_uuid();
 insert into storage.objects values('pingme-files',path,doc);
 perform public.pingme_chat('post',jsonb_build_object('room',g,'text','Group example','attachment',jsonb_build_object('path',path)));
 r:=public.pingme_alert('group',jsonb_build_object('room',g));
 perform pg_temp.check_result(r->'targets'=jsonb_build_array(repeat('2',48)),'group notice only B');
 perform pg_temp.actor(2);
 perform pg_temp.check_result(jsonb_array_length(public.pingme_chat('sync','{}')->0->'posts')=1 and exists(select from storage.objects where name=path),'member B receives');
 perform pg_temp.actor(3);
 perform pg_temp.check_result(public.pingme_chat('sync','{}')='[]' and not exists(select from storage.objects where name=path),'former member C excluded');
 perform pg_temp.actor(1);
 channel:=public.pingme_channel('create','{"title":"News","description":"sample"}')#>>'{}';
 perform public.pingme_channel('post',jsonb_build_object('id',channel,'body','News test'));
 perform pg_temp.actor(2);
 perform pg_temp.check_result(jsonb_array_length(public.pingme_channel('read',jsonb_build_object('id',channel)))=1,'channel publication visible');
 denied:=false;
 begin perform public.pingme_channel('post',jsonb_build_object('id',channel,'body','Reader'));
 exception when raise_exception then denied:=sqlerrm='Not allowed';end;
 perform pg_temp.check_result(denied,'channel owner publishing');
 for i in 1..3 loop
   perform pg_temp.actor(i);
   perform pg_temp.check_result(public.pingme_store('role','{}')=to_jsonb(i=1),'finance role '||i);
   denied:=false;
   begin perform public.pingme_store('bank','{"details":"Fixture only"}');
   exception when raise_exception then denied:=sqlerrm='Not permitted';end;
   perform pg_temp.check_result(denied=(i<>1),'finance settings '||i);
 end loop;
 for i in 1..2 loop
   perform pg_temp.actor(i);
   perform public.pingme_secure('register',jsonb_build_object('bundle',jsonb_build_object('ex',repeat('A',87),'sig',repeat('B',87))));
 end loop;
 perform pg_temp.actor(1);
 perform public.pingme_secure('lock',jsonb_build_object('peer',b));
 denied:=false;
 begin insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text,client_key) values(a,b,'A','Test ordinary message',gen_random_uuid());
 exception when raise_exception then denied:=sqlerrm='Secure chat required'; end;
 perform pg_temp.check_result(denied,'protected DM refuses ordinary message');
 perform public.pingme_secure('lock',jsonb_build_object('room',g));
 denied:=false;
 begin perform public.pingme_chat('post',jsonb_build_object('room',g,'text','Test ordinary group message'));
 exception when raise_exception then denied:=sqlerrm='Secure group required';end;
 perform pg_temp.check_result(denied,'protected group refuses ordinary message');
end$$;
reset role;
insert into auth.sessions(id,user_id) values(md5('new B')::uuid,md5('actor2')::uuid);
set local role authenticated;
do $$begin
 perform pg_temp.actor(2);
 perform set_config('request.jwt.claims',(auth.jwt()||jsonb_build_object('session_id',md5('new B')::uuid,'amr',jsonb_build_array(jsonb_build_object('method','password'))))::text,true);
 perform pg_temp.check_result(not public.pingme_activate(false),'session switch requires confirmation');
 perform pg_temp.check_result(public.pingme_activate(true),'confirmed switch to new B');
 perform pg_temp.check_result(public.pingme_current() and (select count(*)=1 from public.pingme_inbox where text='sample'),'new B sees prior inbox');
 perform pg_temp.actor(3);
 insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text,client_key)
 values(current_setting('fixture.p3'),current_setting('fixture.p2'),'C','Message after switch',md5('after')::uuid);
 perform pg_temp.check_result((public.pingme_alert('message',jsonb_build_object('peer',current_setting('fixture.p2'),'key',md5('after')::uuid))->'targets')='[]'::jsonb,'no push to old B session');
end$$;
set local role authenticated;
do $$begin
 perform pg_temp.actor(2);
 perform pg_temp.check_result(not public.pingme_current() and not exists(select from public.pingme_inbox) and not exists(select from storage.objects),'inactive device loses visibility');
end$$;

-- Stage 3 uses the versioned information desk migration.
reset role;
set local role authenticated;
do $$
declare denied boolean; r jsonb; ticket text; b text:=current_setting('fixture.p2'); k uuid:=gen_random_uuid(); newb text;
begin
 perform pg_temp.actor(2);
 newb:=(auth.jwt()||jsonb_build_object('session_id',md5('new B')::uuid,'amr',jsonb_build_array(jsonb_build_object('method','password'))))::text;
 denied:=false;
 begin perform public.pingme_desk('panel'); exception when raise_exception then denied:=sqlerrm='Inactive'; end;
 perform pg_temp.check_result(denied,'old B loses desk panel');
 perform set_config('request.jwt.claims',newb,true);
 perform public.pingme_chat('subscribe',jsonb_build_object('sealed',repeat('Z',48)));
 perform pg_temp.check_result((public.pingme_desk('summary')->>'staff')::boolean,'active B information staff');
 perform public.pingme_desk('save','{"field":"auto_reply","body":"Received","rev":0}');
 perform public.pingme_desk('save','{"field":"notice","body":"Sample","rev":1}');
 perform public.pingme_desk('save','{"field":"faq","items":[{"q":"Test","a":"OK"}],"rev":2}');
 denied:=false;
 begin perform public.pingme_desk('save','{"field":"notice","body":"Old","rev":1}'); exception when raise_exception then denied:=sqlerrm='Refresh'; end;
 perform pg_temp.check_result(denied,'stale notice update refused');
 for i in 1..3 by 2 loop
  perform pg_temp.actor(i);
  r:=public.pingme_desk('summary');
  perform pg_temp.check_result(r->>'staff'='false' and r->>'notice'='Sample' and r#>>'{faq,0,a}'='OK' and r->>'rev'='3','read notice and FAQ as nonstaff '||i);
  denied:=false;
  begin perform public.pingme_desk('panel'); exception when raise_exception then denied:=sqlerrm='Forbidden'; end;
  perform pg_temp.check_result(denied,'nonstaff panel excluded '||i);
  denied:=false;
  begin perform public.pingme_desk('save','{"field":"notice","body":"Other","rev":3}'); exception when raise_exception then denied:=sqlerrm='Forbidden'; end;
  perform pg_temp.check_result(denied,'nonstaff publication refused '||i);
 end loop;
 perform public.pingme_desk('report','{"body":"Ticket C"}');
 r:=public.pingme_desk('mine');
 perform pg_temp.check_result(jsonb_array_length(r)=1 and r#>>'{0,ack}'='Received','own ticket and automatic acknowledgement C');
 denied:=false;
 begin perform public.pingme_desk('report','{"body":"Second"}'); exception when raise_exception then denied:=sqlerrm='Wait'; end;
 perform pg_temp.check_result(denied,'rapid second report postponed');
 perform pg_temp.actor(1);
 perform pg_temp.check_result(public.pingme_desk('mine')='[]','finance cannot see C report in mine');
 perform set_config('request.jwt.claims',newb,true);
 r:=public.pingme_desk('panel');
 ticket:=r#>>'{tickets,0,id}';
 perform pg_temp.check_result(r->>'pending'='1' and r#>>'{tickets,0,body}'='Ticket C' and ticket is not null,'new B sees pending report');
 perform public.pingme_desk('answer',jsonb_build_object('id',ticket,'body','Resolved'));
 perform pg_temp.check_result(public.pingme_desk('panel')->>'pending'='0','answered ticket leaves queue');
 denied:=false;
 begin perform public.pingme_desk('answer',jsonb_build_object('id',ticket,'body','Repeat')); exception when raise_exception then denied:=sqlerrm='Closed'; end;
 perform pg_temp.check_result(denied,'closed answer preserved');
 perform pg_temp.actor(3);
 perform pg_temp.check_result(public.pingme_desk('mine')#>>'{0,answer}'='Resolved','C receives exact reply');
 insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text,client_key) values(current_setting('fixture.p3'),b,'C','After new subscription',k);
 r:=public.pingme_alert('message',jsonb_build_object('peer',b,'key',k));
 perform pg_temp.check_result(r->'targets'=jsonb_build_array(repeat('Z',48)),'only new B notification target');
 perform pg_temp.actor(2);
 perform pg_temp.check_result(not exists(select from public.pingme_inbox where client_key=k),'old B still excluded after resubscription');
 perform set_config('request.jwt.claims',newb,true);
 perform pg_temp.check_result((select count(*)=1 from public.pingme_inbox where client_key=k),'new B receives one post-transfer message');
end$$;
reset role;
do $$begin
 perform pg_temp.check_result(not has_table_privilege('authenticated','pingme_private.desk_tickets','select') and not has_table_privilege('anon','pingme_private.desk_tickets','select'),'desk table restricted');
 perform pg_temp.check_result(not has_function_privilege('anon','public.pingme_desk(text,jsonb)','execute'),'desk requires login');
end$$;
update pingme_private.desk_tickets set created=now()-interval '3 minutes';
set local role authenticated;
do $$declare blocked boolean:=false;
begin
 perform pg_temp.actor(3);
 perform public.pingme_desk('report','{"body":"Follow up"}');
 perform pg_temp.check_result(jsonb_array_length(public.pingme_desk('mine'))=2,'new ticket after prior answer');
 reset role;
 update pingme_private.desk_tickets set created=now()-interval '2 minutes' where answered is null;
 set local role authenticated;
 begin perform public.pingme_desk('report','{"body":"Duplicate pending"}'); exception when unique_violation then blocked:=true; end;
 perform pg_temp.check_result(blocked,'one pending ticket per reporter even after cooldown');
end$$;
reset role;
select pg_temp.check_result(not has_table_privilege('authenticated','pingme_private.group_object_review','select'),'review private');
select pg_temp.check_result(exists(select from pingme_private.group_object_review where disposition='retain'),'linked object protected');
insert into storage.objects(bucket_id,name) select 'pingme-files',creator||'/'||id||'/'||gen_random_uuid() from pingme_private.rooms limit 1;
select pg_temp.check_result(exists(select from pingme_private.group_object_review where disposition='hold_unlinked'),'unlinked held');
update pingme_private.posts set body='[Pesan dihapus]',attachment=null where object_key is not null;
select pg_temp.check_result(exists(select from pingme_private.group_object_review where disposition='review_deleted'),'deleted object flagged without removal');
rollback;
