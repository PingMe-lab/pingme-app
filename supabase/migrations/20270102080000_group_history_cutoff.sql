-- Existing memberships have no recorded join time. New and returning members
-- start at the last committed post under the same room lock as chat('post').
create table pingme_private.room_joins(
  room uuid not null references pingme_private.rooms(id) on delete cascade,
  pin text not null,
  after_post bigint not null,
  joined_at timestamptz not null,
  primary key(room,pin)
);
alter table pingme_private.room_joins enable row level security;
revoke all on pingme_private.room_joins from public,anon,authenticated;
create index posts_room_id on pingme_private.posts(room,id);

create function pingme_private.record_room_joins() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from pingme_private.room_joins j where j.room=new.id and not (j.pin=any(new.members));
  insert into pingme_private.room_joins(room,pin,after_post,joined_at)
    select new.id,member,coalesce((select max(p.id) from pingme_private.posts p where p.room=new.id),0),clock_timestamp()
    from unnest(new.members) member where not (member=any(old.members));
  return new;
end $$;
revoke all on function pingme_private.record_room_joins() from public,anon,authenticated;
create trigger record_room_joins after update of members on pingme_private.rooms
  for each row when (new.members is distinct from old.members) execute function pingme_private.record_room_joins();

-- Patch only the two post lookups of the existing multi-purpose RPC. Fail the
-- migration on a mismatched definition instead of replacing unrelated changes.
do $migration$
declare
  def text:=pg_get_functiondef('pingme_private.chat(text,jsonb)'::regprocedure);
  sync_filter text:='p.room=r.id and p.rev>';
  target_filter text:='where room=g.id and id=';
  projection text:='to_jsonb(r)||jsonb_build_object(''numbers'',';
begin
  if strpos(def,sync_filter)=0 or strpos(def,target_filter)=0 or strpos(def,projection)=0 then
    raise exception 'Unexpected chat definition';
  end if;
  def:=replace(def,projection,$patch$to_jsonb(r)||jsonb_build_object(
        'after_post',coalesce((select j.after_post from pingme_private.room_joins j where j.room=r.id and j.pin=me),0),
        'quote_after',coalesce((select max(j.after_post) from pingme_private.room_joins j where j.room=r.id),0),
        'numbers',$patch$);
  def:=replace(def,sync_filter,$patch$p.room=r.id
        and p.id>coalesce((select j.after_post from pingme_private.room_joins j where j.room=r.id and j.pin=me),0)
        and p.rev>$patch$);
  def:=replace(def,target_filter,$patch$where room=g.id
     and id>coalesce((select j.after_post from pingme_private.room_joins j where j.room=g.id and j.pin=me),0)
     and id=$patch$);
  execute def;
end $migration$;

-- Encrypted attachment paths are inside ciphertext. Guard the storage object
-- itself, including a returning uploader's independent download policy.
create function pingme_private.room_file_visible(path text, uploaded timestamptz) returns boolean
language sql stable security definer set search_path='' as $$
  select pingme_private.is_current() and exists(
    select from pingme_private.rooms r
    join public.pingme_accounts a on a.owner_id=auth.uid() and a.pin=any(r.members)
    left join pingme_private.room_joins j on j.room=r.id and j.pin=a.pin
    where r.id::text=split_part(path,'/',2) and (j.room is null or uploaded>=j.joined_at)
  )
$$;
revoke all on function pingme_private.room_file_visible(text,timestamptz) from public,anon;
grant execute on function pingme_private.room_file_visible(text,timestamptz) to authenticated;
create policy group_history_files on storage.objects as restrictive for select to authenticated
  using (bucket_id<>'pingme-files' or name !~ '^PM-[A-F0-9]{12}/[a-f0-9-]{36}/[a-f0-9-]{36}$'
    or pingme_private.room_file_visible(name,created_at));
