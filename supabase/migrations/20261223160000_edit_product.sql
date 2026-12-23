alter table pingme_private.products add column revision integer not null default 1;
do $migration$
declare src text:=pg_get_functiondef('pingme_private.shop(text,jsonb)'::regprocedure);
begin
 if position('if pingme_private.is_current() is not true' in src)=0 or position('p.extra_images,p.created' in src)=0 or position('elsif op=''publish'' then' in src)=0 then raise exception 'Unexpected shop definition';end if;
 src:=replace(src,'p.extra_images,p.created','p.extra_images,p.revision,p.created');
 src:=replace(src,'elsif op=''publish'' then',$edit$elsif op='edit_product' then
  update pingme_private.products
   set title=btrim(data->>'title'),price=btrim(data->>'price'),
       description=data->>'description',image=data->>'image',extra_images=data->'extra_images',revision=revision+1
   where id=(data->>'id')::uuid and seller=me and revision=(data->>'revision')::integer;
  if not found then raise exception 'Product unavailable'; end if;
 elsif op='publish' then$edit$);
 execute src;
end $migration$;
