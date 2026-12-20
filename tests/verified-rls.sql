-- Run against a disposable Supabase database after applying the migration.
-- No messages are sent to the production project. All fixtures roll back.
begin;
insert into auth.users(id,email,email_confirmed_at)
values ('11111111-1234-4123-8123-111111111111','fixture1@example.invalid',now()),
       ('22222222-1234-4123-8123-222222222222','fixture2@example.invalid',now());
insert into public.pingme_accounts(owner_id,pin) values
('11111111-1234-4123-8123-111111111111','PM-111111111111'),
('22222222-1234-4123-8123-222222222222','PM-222222222222');
set local role anon;
do $$begin
  if has_table_privilege('public.pingme_inbox','SELECT') or
     has_table_privilege('public.pingme_accounts','SELECT') then
    raise exception 'Anonymous read permission';
  end if;
end$$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1234-4123-8123-111111111111","email":"fixture1@example.invalid","role":"authenticated"}';
insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text)
values ('PM-111111111111','PM-222222222222','Fixture','fixture-inbox');
do $$begin
  if (select count(*) from public.pingme_accounts) <> 1 or exists (select from public.pingme_inbox) then
    raise exception 'Account isolation failed';
  end if;
  begin
    insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text)
    values ('PM-222222222222','PM-111111111111','Fixture','invalid');
    raise exception 'Sender isolation failed';
  exception when insufficient_privilege then null;
  end;
end$$;
set local request.jwt.claims = '{"sub":"22222222-1234-4123-8123-222222222222","email":"fixture2@example.invalid","role":"authenticated"}';
do $$begin
  if (select count(*) from public.pingme_inbox where text='fixture-inbox') <> 1 then
    raise exception 'Recipient cannot see message';
  end if;
end$$;
rollback;
