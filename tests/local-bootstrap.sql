-- For an empty local GitHub Actions PostgreSQL service only. No real accounts.
do $$begin if current_database()<>'pm_disposable' then raise exception 'Local test only'; end if; end$$;
create role authenticated nologin;
create role anon nologin;
create schema auth;
create schema storage;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,is_anonymous boolean default false);
create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default clock_timestamp());
create function auth.jwt() returns jsonb language sql stable as $$select current_setting('request.jwt.claims',true)::jsonb$$;
create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);
create table storage.objects(bucket_id text,name text,fixture bytea,primary key(bucket_id,name));
alter table storage.objects enable row level security;
grant usage on schema storage,auth to anon,authenticated;
grant select,insert on storage.objects to authenticated;
