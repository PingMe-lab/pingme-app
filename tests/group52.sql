begin;
create schema pingme_private;
create table pingme_private.rooms(id uuid primary key,members text[]);
create table pingme_private.device_keys(pin text primary key);
create table pingme_private.secure_threads(id text primary key);
create table pingme_private.posts(room uuid,body text);
insert into pingme_private.rooms values(gen_random_uuid(),array['a','b']);
-- MIGRATION
create trigger secure_members before update of members on pingme_private.rooms for each row execute function pingme_private.require_member_keys();
do $$
declare r uuid:=gen_random_uuid();
begin
 if (select count(*) from pingme_private.secure_threads)<>1 then raise exception 'old room skipped';end if;
 insert into pingme_private.rooms values(r,array['a','b','c','d']);
 if not exists(select 1 from pingme_private.secure_threads where id=r::text) then raise exception 'new room skipped';end if;
 insert into pingme_private.device_keys values('a'),('b');
 update pingme_private.rooms set members=array['a','b','c'] where id=r;
 begin
  insert into pingme_private.posts values(r,'pending');
  raise exception 'unexpected post';
 exception when others then if sqlerrm<>'Group keys pending' then raise;end if;end;
 insert into pingme_private.device_keys values('c');
 insert into pingme_private.posts values(r,'P22.fixture');
 begin
  update pingme_private.rooms set members=array['a','b','c','d'] where id=r;
  raise exception 'unknown member key';
 exception when others then if sqlerrm<>'Member needs key' then raise;end if;end;
end $$;
rollback;
