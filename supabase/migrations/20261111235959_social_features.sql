-- supabase/migrations/20261111235959_social_features.sql
-- Unicidad de reintentos de envío, índices de bandeja/favoritos e historial paginado por fecha e ID con RLS.
-- Historial aplicado: los comentarios son explicativos; los cambios de comportamiento requieren otra migración.
-- Guía completa: docs/guia-codigo/README.md.

-- Retries use a client-generated nonce; identity and timestamps remain server-owned.
alter table public.messages add column client_nonce uuid not null default gen_random_uuid();
alter table public.messages add constraint messages_sender_nonce unique(sender_id, client_nonce);
grant insert(client_nonce) on public.messages to authenticated;

-- Índice favorites_recent: apoya las consultas o unicidad declaradas en sus columnas y condición.
create index favorites_recent on public.favorites(user_id, created_at desc, product_id desc);
-- Índice conversations_buyer_recent: apoya las consultas o unicidad declaradas en sus columnas y condición.
create index conversations_buyer_recent on public.conversations(buyer_id, updated_at desc, id desc);
-- Índice conversations_seller_recent: apoya las consultas o unicidad declaradas en sus columnas y condición.
create index conversations_seller_recent on public.conversations(seller_id, updated_at desc, id desc);

-- Keyset pagination has a deterministic UUID tie-breaker. Invoker rights preserve RLS.
-- Devuelve una página con desempate por UUID. Valida cursor y límite y conserva las políticas del invocador. El permiso EXECUTE se fija explícitamente más abajo.
create function public.list_conversation_messages(
  p_conversation_id uuid,
  p_cursor_at timestamptz default null,
  p_cursor_id uuid default null,
  p_direction text default 'older',
  p_limit integer default 51
) returns setof public.messages
language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_direction not in ('older','newer') or p_direction is null
    or p_limit is null or p_limit < 1 or p_limit > 51
    or ((p_cursor_at is null) <> (p_cursor_id is null)) then
    raise exception 'Invalid message cursor' using errcode = '22023';
  end if;
  return query select m.* from public.messages m
  where m.conversation_id = p_conversation_id and (
    p_cursor_at is null
    or (p_direction = 'older' and (m.created_at,m.id) < (p_cursor_at,p_cursor_id))
    or (p_direction = 'newer' and (m.created_at,m.id) > (p_cursor_at,p_cursor_id))
  ) order by
    case when p_direction = 'older' then m.created_at end desc,
    case when p_direction = 'older' then m.id end desc,
    case when p_direction = 'newer' then m.created_at end asc,
    case when p_direction = 'newer' then m.id end asc
  limit p_limit;
end $$;
revoke all on function public.list_conversation_messages(uuid,timestamptz,uuid,text,integer) from public, anon;
grant execute on function public.list_conversation_messages(uuid,timestamptz,uuid,text,integer) to authenticated;
