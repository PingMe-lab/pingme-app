create table pingme_private.story_views(
 story_id uuid not null references pingme_private.stories(id) on delete cascade,
 reader text not null references public.pingme_accounts(pin) on delete cascade,
 seen_at timestamptz not null default now(), primary key(story_id,reader)
);
create table pingme_private.post_views(
 post_id bigint not null references pingme_private.posts(id) on delete cascade,
 reader text not null references public.pingme_accounts(pin) on delete cascade,
 revision bigint not null, seen_at timestamptz not null default now(), primary key(post_id,reader)
);
alter table pingme_private.story_views enable row level security;
alter table pingme_private.post_views enable row level security;
revoke all on pingme_private.story_views,pingme_private.post_views from public,anon,authenticated;

create function pingme_private.activity(op text,data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me text; sid uuid; rid uuid; pid bigint; result jsonb; manager boolean;
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive';end if;
 select pin into strict me from public.pingme_accounts where owner_id=auth.uid();
 if op='history' then
   select exists(select from pingme_private.store_admins where owner_id=auth.uid()) into manager;
   select coalesce(jsonb_agg(jsonb_build_object('old',n.old_code,'next',n.code,'active',a.contact_pin,'at',n.decided)
     order by n.decided desc),'[]') into result
   from pingme_private.number_orders n left join public.pingme_accounts a on a.owner_id=n.buyer
   where n.stage='approved' and (n.buyer=auth.uid() or manager);
   return result;
 elsif op='view_story' then
   sid:=(data->>'id')::uuid;
   if exists(select from jsonb_array_elements(pingme_private.story('list','{}'::jsonb)) s
             where s->>'id'=sid::text and s->>'pin'<>me) then
     insert into pingme_private.story_views(story_id,reader)
       select id,me from pingme_private.stories where id=sid and author<>me and sent>now()-interval '24 hours'
       on conflict do nothing;
   end if;
   return 'true';
 elsif op='story_readers' then
   sid:=(data->>'id')::uuid;
   if not exists(select from pingme_private.stories where id=sid and author=me and sent>now()-interval '24 hours') then raise exception 'Unavailable'; end if;
   select coalesce(jsonb_agg(jsonb_build_object('pin',v.reader,'number',a.contact_pin,'at',v.seen_at) order by v.seen_at desc),'[]')
     into result from pingme_private.story_views v join public.pingme_accounts a on a.pin=v.reader where v.story_id=sid;
   return result;
 elsif op in ('view_posts','post_readers') then
   rid:=(data->>'room')::uuid;
   if not exists(select from pingme_private.rooms where id=rid and me=any(members)) then raise exception 'Unavailable';end if;
   if op='view_posts' then
     if jsonb_array_length(data->'posts')>100 then raise exception 'Limit';end if;
     insert into pingme_private.post_views as v(post_id,reader,revision)
       select distinct p.id,me,p.rev from jsonb_to_recordset(data->'posts') as x(id bigint,rev bigint)
       join pingme_private.posts p on p.id=x.id and p.room=rid
       where p.author<>me and p.body<>'[Pesan dihapus]' and (p.rev=x.rev or (x.rev is null and not p.edited))
       on conflict(post_id,reader) do update set revision=excluded.revision,seen_at=now()
       where v.revision<excluded.revision;
     return 'true';
   end if;
   pid:=(data->>'id')::bigint;
   if not exists(select from pingme_private.posts where id=pid and room=rid and author=me and body<>'[Pesan dihapus]') then raise exception 'Unavailable';end if;
   select coalesce(jsonb_agg(jsonb_build_object('pin',v.reader,'number',a.contact_pin,'at',v.seen_at) order by v.seen_at desc),'[]')
     into result from pingme_private.post_views v join public.pingme_accounts a on a.pin=v.reader
     join pingme_private.posts p on p.id=v.post_id and p.rev=v.revision
     where p.id=pid and p.room=rid and p.author=me;
   return result;
 end if;
 raise exception 'Invalid operation';
end $$;
revoke all on function pingme_private.activity(text,jsonb) from public,anon;
grant execute on function pingme_private.activity(text,jsonb) to authenticated;
create function public.pingme_activity(op text,data jsonb) returns jsonb
language sql security invoker set search_path='' as $$select pingme_private.activity(op,data)$$;
revoke all on function public.pingme_activity(text,jsonb) from public,anon;
grant execute on function public.pingme_activity(text,jsonb) to authenticated;
