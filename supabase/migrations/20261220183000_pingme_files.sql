-- Paths use sender/recipient/random object ID. Never expose public links.
insert into storage.buckets(id,name,public,file_size_limit)
values ('pingme-files','pingme-files',false,26214400);
create policy pingme_upload on storage.objects for insert to authenticated
with check (
 bucket_id='pingme-files' and (select pingme_private.is_current())
 and name ~ '^PM-[A-F0-9]{12}/PM-[A-F0-9]{12}/[a-f0-9-]{36}$'
 and split_part(name,'/',1)=(select pin from public.pingme_accounts where owner_id=(select auth.uid()))
 and pingme_private.find_contact(split_part(name,'/',2)) is not null
);
create policy pingme_download on storage.objects for select to authenticated
using (
 bucket_id='pingme-files' and (select pingme_private.is_current())
 and (select pin from public.pingme_accounts where owner_id=(select auth.uid()))
 in (split_part(name,'/',1),split_part(name,'/',2))
);
