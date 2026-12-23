alter table pingme_private.products add column extra_images jsonb not null default '[]';
create function pingme_private.valid_gallery(cover text, extras jsonb)
returns boolean language plpgsql immutable strict set search_path='' as $$
declare photo jsonb;
begin
 if jsonb_typeof(extras)<>'array' then return false; end if;
 if jsonb_array_length(extras)>4 or (cover='' and extras<>'[]') then return false; end if;
 for photo in select value from jsonb_array_elements(extras) loop
  if jsonb_typeof(photo)<>'string' or length(photo#>>'{}')>64000 or
     (photo#>>'{}') !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$' then return false; end if;
 end loop;
 return true;
end $$;
revoke all on function pingme_private.valid_gallery(text,jsonb) from public,anon,authenticated;
alter table pingme_private.products add constraint product_image_gallery check (pingme_private.valid_gallery(image,extra_images));
do $migration$
declare src text:=pg_get_functiondef('pingme_private.shop(text,jsonb)'::regprocedure);
begin
 src:=replace(src,'products(seller,title,price,description,image) values','products(seller,title,price,description,image,extra_images) values');
 src:=replace(src,$old$coalesce(data->>'image',''));$old$,$new$coalesce(data->>'image',''),coalesce(data->'extra_images','[]'::jsonb));$new$);
 src:=replace(src,'p.description,p.image,p.created','p.description,p.image,p.extra_images,p.created');
 if regexp_count(src,'extra_images')<>3 then raise exception 'Unexpected shop definition';end if;
 execute src;
end $migration$;
