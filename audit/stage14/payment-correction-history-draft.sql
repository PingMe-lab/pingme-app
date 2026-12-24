-- LOCAL TEST ONLY. Requires both previous correction drafts.
begin;
create function pingme_private.payment_correction_history(kind text, order_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); result jsonb;
begin
 if me is null or pingme_private.is_current() is not true or not exists
 (select 1 from pingme_private.store_admins where owner_id=me) then
  raise exception 'Not permitted';
 end if;
 if kind is null or kind not in ('ad','pin') or order_id is null then raise exception 'Invalid order'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'original',c.original_destination,
 'corrected',c.corrected_destination,'reason',c.reason,'admin',c.corrected_by,
 'time',c.corrected_at) order by c.corrected_at,c.id),'[]'::jsonb)
 into result from pingme_private.payment_corrections c
 where (kind='ad' and c.ad_order_id=order_id) or (kind='pin' and c.pin_order_id=order_id);
 return result;
end;
$$;
revoke all on function pingme_private.payment_correction_history(text,uuid) from public,anon,authenticated;
grant execute on function pingme_private.payment_correction_history(text,uuid) to authenticated;
create function public.pingme_payment_correction_history(kind text, order_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select pingme_private.payment_correction_history(kind,order_id)
$$;
revoke all on function public.pingme_payment_correction_history(text,uuid) from public,anon,authenticated;
grant execute on function public.pingme_payment_correction_history(text,uuid) to authenticated;
commit;
