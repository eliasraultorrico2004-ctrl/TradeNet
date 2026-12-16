-- supabase/migrations/20261110232046_product_catalog.sql
-- Búsqueda indexada y guardado transaccional de datos y fotos con control de concurrencia por updated_at.
-- Historial aplicado: los comentarios son explicativos; los cambios de comportamiento requieren otra migración.
-- Guía completa: docs/guia-codigo/README.md.

-- Search stays in PostgreSQL: all filters and pagination apply to real rows under RLS.
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
alter table public.products add column search_text text generated always as (
  translate(lower(title || ' ' || description), 'áéíóúüñ', 'aeiouun')
) stored;
-- Índice products_public_search_idx: apoya las consultas o unicidad declaradas en sus columnas y condición.
create index products_public_search_idx on public.products using gin(search_text extensions.gin_trgm_ops)
  where status = 'activa' and hidden_at is null and deleted_at is null;

-- Replacing a photo is allowed only with an existing file owned by this product's seller.
-- Keep the last-image guard and all previous invariants.
-- Comprueba ruta, existencia, propiedad y cantidad de fotos y conserva la invariante de última imagen de un artículo publicado. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create or replace function tradenet_private.guard_product_image() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_product public.products; v_id uuid;
begin
  if tg_op = 'DELETE' then v_id := old.product_id; else v_id := new.product_id; end if;
  select * into v_product from public.products where id = v_id for update;
  if tg_op = 'DELETE' then
    if v_product.status in ('activa','vendida') and v_product.deleted_at is null
      and (select count(*) from public.product_images where product_id = v_id) <= 1
    then raise exception 'La publicación debe conservar una foto' using errcode = '23514'; end if;
    return old;
  end if;
  if v_product.deleted_at is not null
    or split_part(new.storage_path, '/', 1) <> v_product.seller_id::text
    or split_part(new.storage_path, '/', 2) <> v_product.id::text
    or not exists(select 1 from storage.objects where bucket_id = 'product-images' and name = new.storage_path)
  then raise exception 'La foto debe pertenecer a esta publicación y existir en Storage' using errcode = '23514'; end if;
  return new;
end; $$;
grant update(storage_path) on public.product_images to authenticated;

-- One transaction commits text, cover, photo membership/order and final publication status.
-- Invoker rights retain the same ownership policies as ordinary API calls.
-- Guarda datos, pertenencia/orden de fotos y estado en una transacción. Bloquea la fila y rechaza una versión updated_at antigua. El permiso EXECUTE se fija explícitamente más abajo.
create function public.save_product_details(
  p_product_id uuid, p_title text, p_description text, p_category_id text, p_city_id text,
  p_price numeric, p_condition text, p_paths text[], p_status text,
  p_expected_updated_at timestamptz
) returns public.products
language plpgsql security invoker set search_path = '' as $$
declare
  v_product public.products; v_image_id uuid; v_used uuid[] := '{}'::uuid[];
  v_path text; v_position integer := 0; v_status text;
begin
  select * into v_product from public.products where id = p_product_id and deleted_at is null for update;
  if not found or v_product.seller_id <> (select auth.uid())
    or not (select tradenet_private.is_confirmed_user())
  then raise exception 'Publicación ajena o cuenta sin confirmar' using errcode = '42501'; end if;
  if p_expected_updated_at is null or v_product.updated_at <> p_expected_updated_at
  then raise exception 'La publicación cambió. Recarga antes de guardar.' using errcode = '40001'; end if;
  if p_paths is null or coalesce(array_ndims(p_paths),1) <> 1 or cardinality(p_paths) > 5
    or cardinality(p_paths) <> (select count(distinct path) from unnest(p_paths) as path)
  then raise exception 'Las fotos deben ser distintas y no superar cinco' using errcode = '23514'; end if;
  v_status := coalesce(p_status, v_product.status);
  if cardinality(p_paths) = 0 and v_status in ('activa','vendida')
  then raise exception 'Añade una foto antes de publicar' using errcode = '23514'; end if;
  -- A deliberate move to a draft/paused state happens before removing its final photo.
  if cardinality(p_paths) = 0 and v_product.status <> v_status then
    update public.products set status = v_status where id = p_product_id;
  end if;
  foreach v_path in array p_paths loop
    v_image_id := null;
    select id into v_image_id from public.product_images where product_id = p_product_id and storage_path = v_path;
    if v_image_id is not null then
      update public.product_images set position = v_position where id = v_image_id;
    else
      select id into v_image_id from public.product_images
        where product_id = p_product_id and storage_path <> all(p_paths) and id <> all(v_used)
        order by position, id limit 1;
      if v_image_id is null then
        insert into public.product_images(product_id, storage_path, position)
          values(p_product_id, v_path, v_position) returning id into v_image_id;
      else
        update public.product_images set storage_path = v_path, position = v_position where id = v_image_id;
      end if;
    end if;
    v_used := array_append(v_used, v_image_id);
    v_position := v_position + 1;
  end loop;
  delete from public.product_images where product_id = p_product_id and id <> all(v_used);
  update public.products set title = p_title, description = p_description, category_id = p_category_id,
    city_id = p_city_id, price = p_price, condition = p_condition, status = v_status
    where id = p_product_id returning * into v_product;
  return v_product;
end; $$;
revoke all on function public.save_product_details(uuid,text,text,text,text,numeric,text,text[],text,timestamptz) from public, anon, authenticated;
grant execute on function public.save_product_details(uuid,text,text,text,text,numeric,text,text[],text,timestamptz) to authenticated;
notify pgrst, 'reload schema';
