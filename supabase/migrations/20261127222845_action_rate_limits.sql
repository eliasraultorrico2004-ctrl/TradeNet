-- supabase/migrations/20261127222845_action_rate_limits.sql
-- Ventanas móviles de frecuencia por cuenta y acción. Los triggers y la RPC de imágenes impiden eludir el límite usando REST directamente.
-- Historial aplicado: los comentarios son explicativos; los cambios de comportamiento requieren otra migración.
-- Guía completa: docs/guia-codigo/README.md.

-- Exact sliding windows; successful writes cannot bypass limits through REST/RPC.
-- Eventos privados que permiten comprobar ventanas móviles exactas por cuenta y operación.
create table tradenet_private.action_rate_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('message','conversation','product_create','product_edit','report','image')),
  occurred_at timestamptz not null
);
-- Índice action_rate_events_recent: apoya las consultas o unicidad declaradas en sus columnas y condición.
create index action_rate_events_recent on tradenet_private.action_rate_events(user_id, action, occurred_at);
alter table tradenet_private.action_rate_events enable row level security;
revoke all on tradenet_private.action_rate_events from public, anon, authenticated, service_role;
revoke all on sequence tradenet_private.action_rate_events_id_seq from public, anon, authenticated, service_role;

-- Returns 0 if admitted, otherwise the earliest safe retry delay (seconds).
-- Only trusted triggers and the service-only image wrapper can invoke this helper.
-- Serializa por usuario/acción y comprueba la ventana móvil; devuelve cero si admite o segundos hasta el siguiente intento seguro. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.consume_action_rate(p_user uuid, p_action text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_minute integer; v_hour integer; v_recent bigint; v_total bigint;
  v_now timestamptz; v_first timestamptz; v_retry integer := 0;
begin
  if p_user is null or not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null)
    or not tradenet_private.account_active(p_user) then
    raise exception 'Cuenta no disponible' using errcode='42501';
  end if;
  case p_action
    when 'message' then v_minute := 30; v_hour := 300;
    when 'conversation' then v_minute := 5; v_hour := 30;
    when 'product_create' then v_minute := 3; v_hour := 20;
    when 'product_edit' then v_minute := 30; v_hour := 200;
    when 'report' then v_minute := 3; v_hour := 20;
    when 'image' then v_minute := 10; v_hour := 60;
    else raise exception 'Acción inválida' using errcode='22023';
  end case;
  -- The time must be read AFTER acquiring the lock, including after queueing.
  perform pg_advisory_xact_lock(hashtextextended('action-rate:'||p_user::text||':'||p_action,0));
  v_now := clock_timestamp();
  delete from tradenet_private.action_rate_events
    where user_id=p_user and action=p_action and occurred_at <= v_now - interval '1 hour';
  select count(*) filter(where occurred_at > v_now - interval '1 minute'), count(*)
    into v_recent,v_total from tradenet_private.action_rate_events where user_id=p_user and action=p_action;
  if v_recent >= v_minute then
    select occurred_at into v_first from tradenet_private.action_rate_events
      where user_id=p_user and action=p_action and occurred_at > v_now - interval '1 minute'
      order by occurred_at,id offset (v_recent-v_minute) limit 1;
    v_retry := greatest(1,ceil(extract(epoch from (v_first+interval '1 minute'-v_now)))::integer);
  end if;
  if v_total >= v_hour then
    select occurred_at into v_first from tradenet_private.action_rate_events
      where user_id=p_user and action=p_action order by occurred_at,id offset (v_total-v_hour) limit 1;
    v_retry := greatest(v_retry,1,ceil(extract(epoch from (v_first+interval '1 hour'-v_now)))::integer);
  end if;
  if v_retry > 0 then return v_retry; end if;
  insert into tradenet_private.action_rate_events(user_id,action,occurred_at) values(p_user,p_action,v_now);
  return 0;
end; $$;
revoke all on function tradenet_private.consume_action_rate(uuid,text) from public,anon,authenticated,service_role;

-- Aplica los límites desde triggers, incluso si el cliente evita los formularios de React. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.enforce_action_rate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_action text; v_retry integer;
begin
  if tg_table_name='messages' then v_actor := new.sender_id; v_action := 'message';
  elsif tg_table_name='conversations' then v_actor := new.buyer_id; v_action := 'conversation';
  elsif tg_table_name in ('reports','safety_reports') then v_actor := new.reporter_id; v_action := 'report';
  elsif tg_table_name='products' then
    v_actor := new.seller_id;
    if tg_op='INSERT' then v_action := 'product_create';
    else
      if (new.title,new.description,new.category_id,new.city_id,new.price,new.condition,new.status,new.deleted_at)
        is not distinct from (old.title,old.description,old.category_id,old.city_id,old.price,old.condition,old.status,old.deleted_at)
      then return new; end if;
      v_action := 'product_edit';
    end if;
  elsif tg_table_name='product_images' then
    if tg_op='UPDATE' and (new.position,new.storage_path) is not distinct from (old.position,old.storage_path) then return new; end if;
    select seller_id into v_actor from public.products where id=case when tg_op='DELETE' then old.product_id else new.product_id end;
    v_action := 'product_edit';
  end if;
  -- Existing RLS, column grants and guards authorize client identity/ownership.
  -- Server maintenance and moderation of another seller do not use their budget.
  if v_actor is not distinct from auth.uid() and v_actor is not null then
    v_retry := tradenet_private.consume_action_rate(v_actor,v_action);
    if v_retry > 0 then
      raise sqlstate 'PT429' using message='rate_limited',
        detail=jsonb_build_object('action',v_action,'retryAfter',v_retry)::text,
        hint='Espera antes de volver a intentar.';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end; $$;
revoke all on function tradenet_private.enforce_action_rate() from public,anon,authenticated,service_role;

-- AFTER triggers only charge inserted rows: ON CONFLICT retries remain idempotent.
-- Trigger messages_rate_limit: aplica la regla en PostgreSQL aunque la operación no pase por React.
create trigger messages_rate_limit after insert on public.messages for each row execute function tradenet_private.enforce_action_rate();
-- Trigger conversations_rate_limit: aplica la regla en PostgreSQL aunque la operación no pase por React.
create trigger conversations_rate_limit after insert on public.conversations for each row execute function tradenet_private.enforce_action_rate();
-- Trigger products_rate_limit: aplica la regla en PostgreSQL aunque la operación no pase por React.
create trigger products_rate_limit after insert or update on public.products for each row execute function tradenet_private.enforce_action_rate();
-- Trigger product_images_rate_limit: aplica la regla en PostgreSQL aunque la operación no pase por React.
create trigger product_images_rate_limit after insert or update or delete on public.product_images for each row execute function tradenet_private.enforce_action_rate();
-- Trigger safety_reports_rate_limit: aplica la regla en PostgreSQL aunque la operación no pase por React.
create trigger safety_reports_rate_limit after insert on public.safety_reports for each row execute function tradenet_private.enforce_action_rate();
-- Trigger legacy_reports_rate_limit: aplica la regla en PostgreSQL aunque la operación no pase por React.
create trigger legacy_reports_rate_limit after insert on public.reports for each row execute function tradenet_private.enforce_action_rate();

-- This RPC is service-only; the Edge Function derives p_user from verified Auth.
-- Keep SECURITY DEFINER code in the unexposed schema, not in the public wrapper.
-- Reserva frecuencia antes de leer o decodificar la imagen; solo puede invocarla el servicio autorizado. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.consume_image_rate_limit(p_user uuid) returns integer
language sql security definer set search_path = '' as $$
  select tradenet_private.consume_action_rate(p_user,'image');
$$;
-- Reserva frecuencia antes de leer o decodificar la imagen; solo puede invocarla el servicio autorizado. El permiso EXECUTE se fija explícitamente más abajo.
create function public.consume_image_rate_limit(p_user uuid) returns integer
language sql security invoker set search_path = '' as $$
  select tradenet_private.consume_image_rate_limit(p_user);
$$;
revoke all on function tradenet_private.consume_image_rate_limit(uuid), public.consume_image_rate_limit(uuid) from public,anon,authenticated,service_role;
grant execute on function tradenet_private.consume_image_rate_limit(uuid), public.consume_image_rate_limit(uuid) to service_role;
notify pgrst,'reload schema';
