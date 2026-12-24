-- DRAFT FOR LOCAL TEST ONLY. Do not apply to production.
begin;
create table pingme_private.payment_corrections (
 id uuid primary key default gen_random_uuid(),
 ad_order_id uuid references pingme_private.orders(id),
 pin_order_id uuid references pingme_private.number_orders(id),
 original_destination text not null,
 corrected_destination text not null,
 reason text not null check (char_length(reason) between 10 and 500),
 corrected_by uuid not null,
 corrected_at timestamptz not null default now(),
 check (num_nonnulls(ad_order_id,pin_order_id)=1),
 check (original_destination <> corrected_destination)
);
alter table pingme_private.payment_corrections enable row level security;
revoke all on pingme_private.payment_corrections from public, anon, authenticated;
create function pingme_private.record_payment_correction(kind text, order_id uuid, corrected text, explanation text)
returns uuid language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); original text; result uuid;
begin
 if me is null or pingme_private.is_current() is not true or not exists
 (select 1 from pingme_private.store_admins where owner_id=me) then
  raise exception 'Not permitted';
 end if;
 if kind='ad' then
  select destination into strict original from pingme_private.orders where id=order_id for update;
 elsif kind='pin' then
  select destination into strict original from pingme_private.number_orders where id=order_id for update;
  if original='PROMO100' then raise exception 'Not a paid order'; end if;
 else raise exception 'Invalid order type';
 end if;
 if corrected is null or char_length(corrected)>250 or corrected !~ '^Bank: [^\n]+\nNo\. rekening: [0-9]+\nAtas nama: [^\n]+$' then
  raise exception 'Invalid destination';
 end if;
 insert into pingme_private.payment_corrections(ad_order_id,pin_order_id,original_destination,corrected_destination,reason,corrected_by)
 values(case when kind='ad' then order_id end,case when kind='pin' then order_id end,original,btrim(corrected),btrim(explanation),me)
 returning id into result;
 return result;
end;
$$;
revoke all on function pingme_private.record_payment_correction(text,uuid,text,text) from public,anon,authenticated;
-- No API grant or public wrapper until local authorization and regression tests pass.
commit;
