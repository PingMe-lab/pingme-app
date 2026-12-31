-- Group encryption policy is independent of rooms.locked (admin posting only).
create or replace function pingme_private.protect_new_room()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into pingme_private.secure_threads(id) values(new.id::text) on conflict do nothing;
 return new;
end $$;
revoke all on function pingme_private.protect_new_room() from public;
create trigger protect_new_room after insert on pingme_private.rooms
 for each row execute function pingme_private.protect_new_room();

insert into pingme_private.secure_threads(id)
 select id::text from pingme_private.rooms on conflict do nothing;

-- Allow removal while other original members are still registering their keys.
create or replace function pingme_private.require_member_keys()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.members is distinct from old.members and exists(
   select from unnest(new.members) member where not (member=any(old.members))
   and not exists(select from pingme_private.device_keys where pin=member)
 ) then raise exception 'Member needs key';end if;
 return new;
end $$;

-- The existing require_secure_group trigger still validates the full recipient list.
create or replace function pingme_private.group_keys_ready()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and new.body='[Pesan dihapus]' then return new;end if;
 if not exists(select from pingme_private.secure_threads where id=new.room::text)
 or exists(select from pingme_private.rooms r,unnest(r.members) member
           where r.id=new.room and not exists(select from pingme_private.device_keys where pin=member))
 then raise exception 'Group keys pending';end if;
 return new;
end $$;
revoke all on function pingme_private.group_keys_ready() from public;
create trigger group_keys_ready before insert or update of body on pingme_private.posts
 for each row execute function pingme_private.group_keys_ready();
