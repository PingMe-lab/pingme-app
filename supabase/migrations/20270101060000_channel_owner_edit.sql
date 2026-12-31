CREATE OR REPLACE FUNCTION public.pingme_channel(op text, data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); cid uuid:=(data->>'id')::uuid; pid bigint:=(data->>'post')::bigint; own boolean; result jsonb;
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive';end if;
 if op='create' then
  perform 1 from public.pingme_accounts where owner_id=u for update;
  if (select count(*) from pingme_private.channels where owner_id=u)>=10 then raise exception 'Limit';end if;
  insert into pingme_private.channels(owner_id,title,description) values(u,trim(data->>'title'),trim(coalesce(data->>'description',''))) returning id into cid;
  return to_jsonb(cid);
 end if;
 if op='list' then
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (
   select c.id,c.title,c.description,c.owner_id=u as mine,
   exists(select 1 from pingme_private.followers f where f.channel=c.id and f.member=u) as following,
   (select count(*) from pingme_private.followers f where f.channel=c.id) as followers
   from pingme_private.channels c where (data->>'scope' is distinct from 'mine' or c.owner_id=u) and (cid is null or c.id=cid) and strpos(lower(c.title),lower(left(coalesce(data->>'q',''),65)))>0
   order by mine desc,following desc,c.updated desc,c.id limit 40 offset greatest(0,coalesce((data->>'offset')::int,0))) x;
  return result;
 end if;
 select owner_id=u into strict own from pingme_private.channels where id=cid;
 if op='read' then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]') into result from (
   select b.id,b.body,b.photo,b.sent,(select emoji from pingme_private.channel_reactions r where r.post=b.id and r.member=u) as mine,
   (select jsonb_object_agg(z.emoji,z.n) from (select emoji,count(*) n from pingme_private.channel_reactions where post=b.id group by emoji) z) as reactions
   from pingme_private.broadcasts b where b.channel=cid and (pid is null or b.id<pid) order by b.id desc limit 8)x;
  return result;
 elsif op='follow' and not own then
  if (data->>'on')::boolean then insert into pingme_private.followers values(cid,u) on conflict do nothing;
  else delete from pingme_private.followers where channel=cid and member=u;end if;
 elsif op='react' and exists(select 1 from pingme_private.broadcasts where channel=cid and id=pid) then
  if data->>'emoji'='' then delete from pingme_private.channel_reactions where post=pid and member=u;
  else insert into pingme_private.channel_reactions values(pid,u,data->>'emoji') on conflict(post,member) do update set emoji=excluded.emoji; end if;
 elsif op='post' and own then
  perform 1 from pingme_private.channels where id=cid for update;
  if (select count(*) from pingme_private.broadcasts where channel=cid and sent>now()-interval '1 day')>=40 then raise exception 'Limit';end if;
  insert into pingme_private.broadcasts(channel,body,photo) values(cid,trim(coalesce(data->>'body','')),data->>'photo');
  update pingme_private.channels set updated=now() where id=cid;
 elsif op='edit_channel' and own then
  update pingme_private.channels set title=trim(coalesce(data->>'title','')),description=trim(coalesce(data->>'description','')),updated=now()
   where id=cid and owner_id=u;
  if not found then raise exception 'Not allowed';end if;
 elsif op='edit_post' and own then
  perform 1 from pingme_private.channels where id=cid and owner_id=u for update;
  if not found then raise exception 'Not allowed';end if;
  update pingme_private.broadcasts set body=trim(coalesce(data->>'body','')),
   photo=case when data ? 'photo' then data->>'photo' else photo end
   where channel=cid and id=pid;
  if not found then raise exception 'Not allowed';end if;
  update pingme_private.channels set updated=now() where id=cid and owner_id=u;
 elsif op='remove' and own then delete from pingme_private.broadcasts where channel=cid and id=pid;
 elsif op='delete' and own then delete from pingme_private.channels where id=cid and owner_id=u;
 else raise exception 'Not allowed';end if;
 return 'true';
end $function$
;
revoke execute on function public.pingme_channel(text,jsonb) from public,anon;
grant execute on function public.pingme_channel(text,jsonb) to authenticated;

