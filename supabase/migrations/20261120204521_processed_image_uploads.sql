-- supabase/migrations/20261120204521_processed_image_uploads.sql
-- Cuotas y reservas de imágenes procesadas. La Edge Function es la entrada autorizada de bytes nuevos; no se reescriben archivos existentes.
-- Historial aplicado: los comentarios son explicativos; los cambios de comportamiento requieren otra migración.
-- Guía completa: docs/guia-codigo/README.md.

-- New bytes only enter via the authenticated image Edge Function.
-- Existing linked images remain readable. No existing bytes are rewritten here.
-- Reservas y archivos contabilizados por cuenta para aplicar cuotas de cantidad y bytes.
create table tradenet_private.image_assets (
  bucket_id text not null check(bucket_id in ('avatars','product-images')),
  path text not null, user_id uuid not null references auth.users(id) on delete cascade,
  bytes bigint not null check(bytes between 1 and 5242880),
  created_at timestamptz not null default now(), primary key(bucket_id,path)
);
-- Índice image_assets_owner: apoya las consultas o unicidad declaradas en sus columnas y condición.
create index image_assets_owner on tradenet_private.image_assets(user_id);
alter table tradenet_private.image_assets enable row level security;
revoke all on tradenet_private.image_assets from public,anon,authenticated;
grant usage on schema tradenet_private to service_role;
-- Account for legacy uploads using Storage metadata; conservative fallback if absent.
insert into tradenet_private.image_assets(bucket_id,path,user_id,bytes)
select o.bucket_id,o.name,p.id,least(5242880,greatest(1,coalesce((to_jsonb(o)->'metadata'->>'size')::bigint,5242880)))
from storage.objects o join public.profiles p on p.id::text=split_part(o.name,'/',1)
where o.bucket_id in ('avatars','product-images');

-- Valida identidad, pertenencia y cuota; reserva una ruta UUID WebP bajo bloqueo transaccional para impedir sobreconsumo concurrente. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.reserve_image_upload(p_user uuid,p_bucket text,p_product uuid,p_bytes bigint) returns text
language plpgsql security definer set search_path='' as $$
declare v_path text; v_count bigint; v_total bigint;
begin
  if not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null)
     or not tradenet_private.account_active(p_user) then raise exception 'Cuenta no disponible' using errcode='42501'; end if;
  if p_bucket is null or p_bucket not in ('avatars','product-images') or p_bytes is null or p_bytes not between 1 and 5242880 then
    raise exception 'Imagen inválida' using errcode='23514'; end if;
  if p_bucket='product-images' and not exists(select 1 from public.products where id=p_product and seller_id=p_user and deleted_at is null) then
    raise exception 'Publicación ajena' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('image-quota:'||p_user::text,0));
  -- Expire abandoned reservations only when no Storage object exists.
  delete from tradenet_private.image_assets a where a.user_id=p_user and a.created_at<now()-interval '15 minutes'
    and not exists(select 1 from storage.objects o where o.bucket_id=a.bucket_id and o.name=a.path);
  select count(*),coalesce(sum(bytes),0) into v_count,v_total from tradenet_private.image_assets where user_id=p_user;
  if v_count>=100 or v_total+p_bytes>104857600 then raise exception 'Cuota de imágenes agotada' using errcode='54000'; end if;
  v_path := p_user::text||'/'||case when p_bucket='product-images' then p_product::text||'/' else '' end||gen_random_uuid()::text||'.webp';
  insert into tradenet_private.image_assets(bucket_id,path,user_id,bytes) values(p_bucket,v_path,p_user,p_bytes);
  return v_path;
end; $$;
-- Valida identidad, pertenencia y cuota; reserva una ruta UUID WebP bajo bloqueo transaccional para impedir sobreconsumo concurrente. El permiso EXECUTE se fija explícitamente más abajo.
create function public.reserve_image_upload(p_user uuid,p_bucket text,p_product uuid,p_bytes bigint) returns text
language sql security invoker set search_path='' as $$ select tradenet_private.reserve_image_upload(p_user,p_bucket,p_product,p_bytes); $$;
-- Libera una reserva fallida únicamente cuando no existe el objeto de Storage correspondiente. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.cancel_image_upload(p_bucket text,p_path text) returns void
language sql security definer set search_path='' as $$
  delete from tradenet_private.image_assets a where a.bucket_id=p_bucket and a.path=p_path
    and not exists(select 1 from storage.objects o where o.bucket_id=p_bucket and o.name=p_path);
$$;
-- Libera una reserva fallida únicamente cuando no existe el objeto de Storage correspondiente. El permiso EXECUTE se fija explícitamente más abajo.
create function public.cancel_image_upload(p_bucket text,p_path text) returns void
language sql security invoker set search_path='' as $$ select tradenet_private.cancel_image_upload(p_bucket,p_path); $$;
-- Libera el registro de cuota después de eliminar físicamente el objeto de Storage. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.release_image_asset() returns trigger
language plpgsql security definer set search_path='' as $$ begin
  delete from tradenet_private.image_assets where bucket_id=old.bucket_id and path=old.name;
  return old;
end; $$;
-- Trigger tradenet_release_image_asset: aplica la regla en PostgreSQL aunque la operación no pase por React.
create trigger tradenet_release_image_asset after delete on storage.objects for each row execute function tradenet_private.release_image_asset();
-- Devuelve consumo y máximos de archivos/bytes de la identidad actual. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.image_usage() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('files',count(*),'bytes',coalesce(sum(bytes),0),'max_files',100,'max_bytes',104857600)
  from tradenet_private.image_assets where user_id=(select auth.uid());
$$;
-- Devuelve consumo y máximos de archivos/bytes de la identidad actual. El permiso EXECUTE se fija explícitamente más abajo.
create function public.image_usage() returns jsonb
language sql stable security invoker set search_path='' as $$ select tradenet_private.image_usage(); $$;
revoke all on function tradenet_private.reserve_image_upload(uuid,text,uuid,bigint),tradenet_private.cancel_image_upload(text,text),tradenet_private.release_image_asset(),tradenet_private.image_usage() from public,anon,authenticated;
revoke all on function public.reserve_image_upload(uuid,text,uuid,bigint),public.cancel_image_upload(text,text),public.image_usage() from public,anon,authenticated;
grant execute on function tradenet_private.reserve_image_upload(uuid,text,uuid,bigint),tradenet_private.cancel_image_upload(text,text),public.reserve_image_upload(uuid,text,uuid,bigint),public.cancel_image_upload(text,text) to service_role;
grant execute on function tradenet_private.image_usage(),public.image_usage() to authenticated;
drop policy tradenet_product_files_insert on storage.objects;
drop policy tradenet_avatars_insert on storage.objects;
notify pgrst,'reload schema';
