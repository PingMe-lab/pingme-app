alter table pingme_private.pictures add column full_photo text;

-- An older app may replace only the thumbnail. Never return the previous HD photo.
create function pingme_private.clear_old_portrait() returns trigger
language plpgsql set search_path='' as $$
begin
 new.full_photo:=null;
 return new;
end $$;
revoke all on function pingme_private.clear_old_portrait() from public;
create trigger clear_old_portrait before update of photo,version on pingme_private.pictures
 for each row execute function pingme_private.clear_old_portrait();

create function public.pingme_portrait(op text,data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me text; peer text:=data->>'peer'; img text:=data->>'hd'; allowed jsonb; result jsonb;
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive';end if;
 select pin into strict me from public.pingme_accounts where owner_id=auth.uid();
 if op='save' then
  if coalesce(data->>'photo','')='' or img is null or length(img)>1200000
   or img !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+=*$' then raise exception 'Invalid image';end if;
  perform pingme_private.chat('photo',jsonb_build_object('photo',data->>'photo'));
  update pingme_private.pictures set full_photo=img where pin=me returning to_jsonb(version) into strict result;
  return result;
 elsif op='view' and peer is not null then
  -- Reuse the exact thumbnail policy. Match its version for a consistent read.
  allowed:=pingme_private.chat('pictures',jsonb_build_object(peer,''));
  if not (allowed ? peer) then return 'null'::jsonb;end if;
  select jsonb_build_object('hd',full_photo,'version',version) into result
   from pingme_private.pictures where pin=peer and version::text=allowed->peer->>'version';
  return coalesce(result,'null'::jsonb);
 end if;
 raise exception 'Invalid operation';
end $$;
revoke all on function public.pingme_portrait(text,jsonb) from public,anon;
grant execute on function public.pingme_portrait(text,jsonb) to authenticated;
