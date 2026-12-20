-- Execute in a disposable database after applying the verified inbox migration.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('11111111-1234-4123-8123-111111111111','fixture1@example.invalid',now()),
 ('22222222-1234-4123-8123-222222222222','fixture2@example.invalid',now()),
 ('33333333-1234-4123-8123-333333333333','fixture3@example.invalid',null);
set local role anon;
do $$begin
  if has_table_privilege('public.pingme_inbox','SELECT') or
     has_table_privilege('public.pingme_accounts','SELECT') or
     has_any_column_privilege('public.pingme_inbox','INSERT') or
     has_any_column_privilege('public.pingme_accounts','INSERT') then
    raise exception 'Anonymous privileges';
  end if;
end$$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-1234-4123-8123-333333333333","email":"fixture3@example.invalid","role":"authenticated"}';
do $$begin
  begin
    insert into public.pingme_accounts(owner_id) values(auth.uid());
    raise exception 'Unconfirmed email accepted';
  exception when insufficient_privilege then null;
  end;
end$$;
set local request.jwt.claims = '{"sub":"11111111-1234-4123-8123-111111111111","email":"fixture1@example.invalid","role":"authenticated"}';
do $$begin
  begin
    insert into public.pingme_accounts(owner_id) values('22222222-1234-4123-8123-222222222222');
    raise exception 'Wrong owner accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.pingme_accounts(owner_id,pin) values(auth.uid(),'PM-AAAAAAAAAAAA');
    raise exception 'User-supplied PIN accepted';
  exception when insufficient_privilege then null;
  end;
end$$;
insert into public.pingme_accounts(owner_id) values(auth.uid());
select set_config('test.alice',(select pin from public.pingme_accounts),true);
set local request.jwt.claims = '{"sub":"22222222-1234-4123-8123-222222222222","email":"fixture2@example.invalid","role":"authenticated"}';
insert into public.pingme_accounts(owner_id) values(auth.uid());
select set_config('test.bob',(select pin from public.pingme_accounts),true);
do $$begin
  if current_setting('test.alice') !~ '^PM-[0-9A-F]{12}$' or
     current_setting('test.bob') !~ '^PM-[0-9A-F]{12}$' then
    raise exception 'PIN format mismatch';
  end if;
end$$;
set local request.jwt.claims = '{"sub":"11111111-1234-4123-8123-111111111111","email":"fixture1@example.invalid","role":"authenticated"}';
insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text)
values (current_setting('test.alice'),current_setting('test.bob'),'Fixture','fixture-inbox');
do $$begin
  if (select count(*) from public.pingme_accounts) <> 1 or exists (select from public.pingme_inbox) then
    raise exception 'Account isolation failed';
  end if;
  begin
    insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text)
    values (current_setting('test.bob'),current_setting('test.alice'),'Fixture','invalid');
    raise exception 'Sender isolation failed';
  exception when insufficient_privilege then null;
  end;
end$$;
reset role;
insert into public.pingme_inbox(sender_pin,receiver_pin,sender_name,text,created_at)
values (current_setting('test.alice'),current_setting('test.bob'),'Fixture','__CALL_SIGNAL__',now()-interval '2 minutes');
set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-1234-4123-8123-222222222222","email":"fixture2@example.invalid","role":"authenticated"}';
do $$begin
  if (select count(*) from public.pingme_inbox where text='fixture-inbox') <> 1
     or exists(select from public.pingme_inbox where text='__CALL_SIGNAL__') then
    raise exception 'Unexpected message or expired call visibility';
  end if;
end$$;
rollback;
