-- LOCAL TEST ONLY. Requires payment-correction-draft.sql.
begin;
create function public.pingme_payment_correction(kind text, order_id uuid, corrected text, explanation text)
returns uuid language sql security invoker set search_path='' as $$
 select pingme_private.record_payment_correction(kind,order_id,corrected,explanation)
$$;
revoke all on function public.pingme_payment_correction(text,uuid,text,text) from public,anon,authenticated;
grant execute on function pingme_private.record_payment_correction(text,uuid,text,text) to authenticated;
grant execute on function public.pingme_payment_correction(text,uuid,text,text) to authenticated;
-- The internal function checks auth.uid(), active device session and payment-admin membership.
-- No table privileges granted. Do not deploy before full local Supabase API tests.
commit;
