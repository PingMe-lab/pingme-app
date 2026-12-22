-- Only the current sender can reconcile a conversation. No receiver policy changes.
create function public.pingme_sent_page(peer text, after_id bigint default 0)
returns table(id bigint,client_key uuid,created_at timestamptz,body text,meta text)
language plpgsql security definer set search_path='' as $$
declare me text;
begin
 if pingme_private.is_current() is not true then raise exception 'Inactive';end if;
 select a.pin into strict me from public.pingme_accounts a where a.owner_id=auth.uid();
 return query select i.id,i.client_key,i.created_at,i.text,
 case when left(i.extra_html,1)='{' and octet_length(i.extra_html)<=64000 then i.extra_html end
 from public.pingme_inbox i
 where i.sender_pin=me and i.receiver_pin=peer and i.id>after_id
 and i.client_key is not null and i.text !~ '^__[A-Z0-9_]+__$'
 and i.number_order_id is null and i.ad_order_id is null
 order by i.id limit 40;
end $$;
revoke all on function public.pingme_sent_page(text,bigint) from public,anon;
grant execute on function public.pingme_sent_page(text,bigint) to authenticated;
