-- Keep full images out of the gallery response and video out of the status poll.
create table pingme_private.product_detail_images(
 product uuid not null references pingme_private.products(id) on delete cascade,
 slot int not null check(slot between 0 and 4), preview text not null,
 jpg bytea not null check(octet_length(jpg) between 128 and 720000),
 primary key(product,slot)
);
create table pingme_private.story_clips(
 story_id uuid primary key references pingme_private.stories(id) on delete cascade,
 mime text not null check(mime in ('video/mp4','video/webm')),
 clip bytea not null check(octet_length(clip) between 128 and 6291456)
);
alter table pingme_private.product_detail_images enable row level security;
alter table pingme_private.story_clips enable row level security;
revoke all on pingme_private.product_detail_images,pingme_private.story_clips from public,anon,authenticated;

create function pingme_private.media16(op text,data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); my_pin text; pid uuid; sid uuid; prior uuid[]; photos jsonb;
 i int; raw bytea; kind text; result jsonb; caption text; visible jsonb;
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive'; end if;
 select pin into strict my_pin from public.pingme_accounts where owner_id=me;
 if op in ('publish','edit_product') then
   perform 1 from public.pingme_accounts where owner_id=me for update;
   if op='publish' then
     select array(select id from pingme_private.products where seller=me) into prior;
   end if;
   perform pingme_private.shop(op,data-'hd');
   if op='publish' then
     select id into strict pid from pingme_private.products where seller=me and not(id=any(prior));
   else
     pid:=(data->>'id')::uuid;
   end if;
   select case when image='' then '[]'::jsonb else jsonb_build_array(image)||extra_images end
     into strict photos from pingme_private.products where id=pid and seller=me;
   if jsonb_array_length(photos)>5 or jsonb_array_length(data->'hd') is distinct from jsonb_array_length(photos) then raise exception 'Invalid image count'; end if;
   -- Copy retained pictures before replacing the gallery, including a moved cover.
   with old as (delete from pingme_private.product_detail_images where product=pid returning slot,preview,jpg)
   insert into pingme_private.product_detail_images(product,slot,preview,jpg)
   select pid,n,photos->>n,old.jpg from old join generate_series(0,jsonb_array_length(photos)-1) n
     on old.preview=photos->>n and old.slot=(data->'hd'->n->>'keep')::int
     where data->'hd'->n->>'jpg' is null;
   for i in 0..jsonb_array_length(photos)-1 loop
     if data->'hd'->i->>'jpg' is not null then
       raw:=decode(data->'hd'->i->>'jpg','base64');
       if substring(raw from 1 for 3)<>decode('ffd8ff','hex') then raise exception 'Invalid image';end if;
       insert into pingme_private.product_detail_images values(pid,i,photos->>i,raw);
     end if;
   end loop;
   return 'true';
 elsif op='detail' then
   pid:=(data->>'id')::uuid;i:=(data->>'slot')::int;
   if not exists(select from jsonb_array_elements(pingme_private.shop('view','{}'::jsonb)->'products') p
     where p->>'id'=pid::text and p->>'revision'=data->>'revision') then raise exception 'Unavailable';end if;
   select to_jsonb(replace(encode(d.jpg,'base64'),chr(10),'')) into result
     from pingme_private.product_detail_images d join pingme_private.products p on p.id=d.product
     where p.id=pid and d.slot=i and d.preview=case when i=0 then p.image else p.extra_images->>(i-1) end;
   return coalesce(result,'false');
 elsif op='post_video' then
   kind:=data->>'mime'; caption:=btrim(coalesce(data->>'text',''));
   if length(caption)>1000 or length(data->>'video')>8388608 then raise exception 'Limit';end if;
   raw:=decode(data->>'video','base64');
   if (kind='video/mp4' and substring(raw from 5 for 4)<>decode('66747970','hex')) or
      (kind='video/webm' and substring(raw from 1 for 4)<>decode('1a45dfa3','hex')) then raise exception 'Invalid video';end if;
   perform 1 from public.pingme_accounts where owner_id=me for update;
   delete from pingme_private.stories where sent<=now()-interval '24 hours';
   if (select coalesce(sum(octet_length(v.clip)),0) from pingme_private.story_clips v join pingme_private.stories s on s.id=v.story_id where s.author=my_pin)+octet_length(raw)>12582912 then raise exception 'Video quota';end if;
   insert into pingme_private.stories(author,label,body) values(my_pin,left(coalesce(data->>'name','PingMe'),80),coalesce(nullif(caption,''),'🎬 Video'))
     returning id into sid;
   insert into pingme_private.story_clips values(sid,kind,raw);
   return 'true';
 elsif op='list' then
   delete from pingme_private.stories where sent<=now()-interval '24 hours' and id in (select story_id from pingme_private.story_clips);
   visible:=pingme_private.story('list','{}'::jsonb);
   select coalesce(jsonb_agg(t.val||jsonb_build_object('hasVideo',v.story_id is not null) order by t.ord),'[]')
     into result from jsonb_array_elements(visible) with ordinality t(val,ord)
     left join pingme_private.story_clips v on v.story_id=(t.val->>'id')::uuid;
   return result;
 elsif op='video' then
   sid:=(data->>'id')::uuid;
   if not exists(select from jsonb_array_elements(pingme_private.story('list','{}'::jsonb)) s where s->>'id'=sid::text) then raise exception 'Unavailable';end if;
   select jsonb_build_object('mime',mime,'video',replace(encode(clip,'base64'),chr(10),'')) into strict result
     from pingme_private.story_clips where story_id=sid;
   return result;
 end if;
 raise exception 'Invalid operation';
end $$;
revoke all on function pingme_private.media16(text,jsonb) from public,anon;
grant execute on function pingme_private.media16(text,jsonb) to authenticated;
create function public.pingme_media16(op text,data jsonb) returns jsonb
language sql security invoker set search_path='' as $$select pingme_private.media16(op,data)$$;
revoke all on function public.pingme_media16(text,jsonb) from public,anon;
grant execute on function public.pingme_media16(text,jsonb) to authenticated;
