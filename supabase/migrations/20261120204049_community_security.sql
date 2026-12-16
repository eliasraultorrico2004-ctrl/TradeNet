-- supabase/migrations/20261120204049_community_security.sql
-- Bloqueos bidireccionales, suspensión consultada en base de datos, reportes con evidencia y acciones administrativas auditadas.
-- Historial aplicado: los comentarios son explicativos; los cambios de comportamiento requieren otra migración.
-- Guía completa: docs/guia-codigo/README.md.

-- Account restrictions and community safety are enforced independently of React.
-- Restricciones de cuenta consultadas en el servidor aunque el JWT anterior siga vigente.
create table tradenet_private.account_restrictions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 1000),
  actor_id uuid references auth.users(id), created_at timestamptz not null default now()
);
-- Auditoría de acciones de seguridad con actor, objetivo, motivo y fecha.
create table tradenet_private.safety_events (
  id uuid primary key default gen_random_uuid(), actor_id uuid references auth.users(id),
  target_id uuid not null, action text not null, reason text not null,
  created_at timestamptz not null default now()
);
alter table tradenet_private.account_restrictions enable row level security;
alter table tradenet_private.safety_events enable row level security;
revoke all on tradenet_private.account_restrictions, tradenet_private.safety_events from public, anon, authenticated;

-- Consulta las restricciones de cuenta almacenadas en el esquema privado. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.account_active(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists(select 1 from tradenet_private.account_restrictions where user_id = p_user);
$$;
-- Consulta confirmación en auth.users; la versión comunitaria también exige cuenta activa, sin confiar en metadatos editables. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create or replace function tradenet_private.is_confirmed_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from auth.users where id = (select auth.uid()) and email_confirmed_at is not null)
    and tradenet_private.account_active((select auth.uid()));
$$;

-- Bloqueos propios; las comprobaciones de contacto consideran ambos sentidos.
create table public.user_blocks (
  blocker_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(), primary key(blocker_id,blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.user_blocks enable row level security;
revoke all on public.user_blocks from public, anon, authenticated;
grant select, delete on public.user_blocks to authenticated;
grant insert(blocked_id) on public.user_blocks to authenticated;
grant all on public.user_blocks to service_role;
-- Índice user_blocks_target: apoya las consultas o unicidad declaradas en sus columnas y condición.
create index user_blocks_target on public.user_blocks(blocked_id);
-- RLS blocks_read_own: USING limita filas existentes y WITH CHECK valida el resultado de una escritura.
create policy blocks_read_own on public.user_blocks for select to authenticated using(blocker_id = (select auth.uid()));
-- RLS blocks_create_own: USING limita filas existentes y WITH CHECK valida el resultado de una escritura.
create policy blocks_create_own on public.user_blocks for insert to authenticated
  with check(blocker_id = (select auth.uid()) and (select tradenet_private.is_confirmed_user()));
-- RLS blocks_delete_own: USING limita filas existentes y WITH CHECK valida el resultado de una escritura.
create policy blocks_delete_own on public.user_blocks for delete to authenticated using(blocker_id = (select auth.uid()));
-- Comprueba que no exista bloqueo entre las cuentas en ninguna dirección y que puedan mantener contacto. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.contact_allowed(p_a uuid,p_b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) in (p_a,p_b) and tradenet_private.account_active(p_a) and tradenet_private.account_active(p_b)
    and not exists(select 1 from public.user_blocks where
      (blocker_id=p_a and blocked_id=p_b) or (blocker_id=p_b and blocked_id=p_a));
$$;
-- A block preserves evidence and history, but stops new contact in BOTH directions.
-- Revalida contacto al insertar conversación o mensaje; un bloqueo impide nuevo contacto sin destruir el historial existente. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.guard_contact() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_buyer uuid; v_seller uuid;
begin
  if tg_table_name='messages' then
    select buyer_id,seller_id into v_buyer,v_seller from public.conversations where id=new.conversation_id;
  else
    select (select auth.uid()),seller_id into v_buyer,v_seller from public.products where id=new.product_id;
  end if;
  -- Serialize contact and blocking on the same unordered pair.
  perform pg_advisory_xact_lock(hashtextextended(least(v_buyer::text,v_seller::text)||greatest(v_buyer::text,v_seller::text),0));
  if not tradenet_private.contact_allowed(v_buyer,v_seller) then
    raise exception 'El contacto no está disponible' using errcode='42501';
  end if;
  return new;
end; $$;
-- Trigger conversations_guard_contact: aplica la regla en PostgreSQL aunque la operación no pase por React.
create trigger conversations_guard_contact before insert on public.conversations for each row execute function tradenet_private.guard_contact();
-- Trigger messages_guard_contact: aplica la regla en PostgreSQL aunque la operación no pase por React.
create trigger messages_guard_contact before insert on public.messages for each row execute function tradenet_private.guard_contact();
-- Serializa el bloqueo con otras acciones de contacto para reducir carreras entre ambas operaciones. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.lock_block() returns trigger
language plpgsql set search_path='' as $$ begin
  perform pg_advisory_xact_lock(hashtextextended(least(new.blocker_id::text,new.blocked_id::text)||greatest(new.blocker_id::text,new.blocked_id::text),0));
  return new;
end; $$;
-- Trigger blocks_lock: aplica la regla en PostgreSQL aunque la operación no pase por React.
create trigger blocks_lock before insert on public.user_blocks for each row execute function tradenet_private.lock_block();

-- RLS products_active_seller: USING limita filas existentes y WITH CHECK valida el resultado de una escritura.
create policy products_active_seller on public.products as restrictive for select to anon,authenticated
  using(seller_id=(select auth.uid()) or (select tradenet_private.is_admin()) or tradenet_private.account_active(seller_id));
-- Centraliza la visibilidad pública y los accesos del propietario/administración; las versiones posteriores consideran suspensión. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create or replace function tradenet_private.can_read_product(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.products where id=p_id and
    (seller_id=(select auth.uid()) or tradenet_private.is_admin() or
      (deleted_at is null and hidden_at is null and status in ('activa','vendida') and tradenet_private.account_active(seller_id))));
$$;
-- A suspended participant cannot read or write private content using an old JWT.
-- RLS conversations_active_account: USING limita filas existentes y WITH CHECK valida el resultado de una escritura.
create policy conversations_active_account on public.conversations as restrictive for select to authenticated
  using((select tradenet_private.is_confirmed_user()));

-- Reportes con evidencia y estados de atención; no expone conversaciones completas a terceros.
create table public.safety_reports (
  id uuid primary key default gen_random_uuid(), reporter_id uuid not null references public.profiles(id),
  target_type text not null check(target_type in ('product','message')), target_id uuid not null,
  subject_id uuid not null references public.profiles(id),
  reason text not null check(reason in ('fraud','harassment','prohibited','other')),
  detail text not null check(char_length(detail)<=1000), evidence jsonb not null,
  status text not null default 'pending' check(status in ('pending','dismissed','hidden','suspended')),
  created_at timestamptz not null default now(), reviewed_at timestamptz
);
-- Índice safety_report_pending: apoya las consultas o unicidad declaradas en sus columnas y condición.
create unique index safety_report_pending on public.safety_reports(reporter_id,target_type,target_id) where status='pending';
-- Índice safety_report_queue: apoya las consultas o unicidad declaradas en sus columnas y condición.
create index safety_report_queue on public.safety_reports(status,created_at);
-- Índice safety_report_subject: apoya las consultas o unicidad declaradas en sus columnas y condición.
create index safety_report_subject on public.safety_reports(subject_id);
alter table public.safety_reports enable row level security;
revoke all on public.safety_reports from public,anon,authenticated;
grant select on public.safety_reports to authenticated;
grant all on public.safety_reports to service_role;
-- RLS safety_reports_read: USING limita filas existentes y WITH CHECK valida el resultado de una escritura.
create policy safety_reports_read on public.safety_reports for select to authenticated
  using((reporter_id=(select auth.uid()) and (select tradenet_private.is_confirmed_user())) or (select tradenet_private.is_admin()));

-- Valida objetivo y visibilidad, captura evidencia autorizada y crea un reporte sin duplicar otro pendiente del mismo usuario. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.submit_safety_report(p_type text,p_target uuid,p_reason text,p_detail text) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_subject uuid; v_evidence jsonb; v_id uuid;
begin
  if not tradenet_private.is_confirmed_user() then raise exception 'Cuenta no disponible' using errcode='42501'; end if;
  if p_reason not in ('fraud','harassment','prohibited','other') or p_reason is null or p_detail is null or char_length(p_detail)>1000 then
    raise exception 'Reporte inválido' using errcode='23514'; end if;
  if p_type='product' then
    select seller_id,jsonb_build_object('title',title,'description',description)
      into v_subject,v_evidence from public.products where id=p_target and deleted_at is null and tradenet_private.can_read_product(id);
  elsif p_type='message' then
    select m.sender_id,jsonb_build_object('body',m.body,'created_at',m.created_at,'conversation_id',m.conversation_id)
      into v_subject,v_evidence from public.messages m where m.id=p_target and tradenet_private.can_read_conversation(m.conversation_id);
  end if;
  if v_subject is null or v_subject=(select auth.uid()) then raise exception 'No puedes reportar este contenido' using errcode='42501'; end if;
  -- Evidence is copied from the server, never accepted from the reporter.
  insert into public.safety_reports(reporter_id,target_type,target_id,subject_id,reason,detail,evidence)
    values(auth.uid(),p_type,p_target,v_subject,p_reason,btrim(p_detail),v_evidence)
    on conflict(reporter_id,target_type,target_id) where status='pending' do nothing returning id into v_id;
  if v_id is null then select id into v_id from public.safety_reports where reporter_id=auth.uid() and target_type=p_type and target_id=p_target and status='pending'; end if;
  return v_id;
end; $$;
-- Valida objetivo y visibilidad, captura evidencia autorizada y crea un reporte sin duplicar otro pendiente del mismo usuario. El permiso EXECUTE se fija explícitamente más abajo.
create function public.submit_safety_report(p_type text,p_target uuid,p_reason text,p_detail text) returns uuid
language sql security invoker set search_path='' as $$ select tradenet_private.submit_safety_report(p_type,p_target,p_reason,p_detail); $$;

-- Exige administración y motivo para suspender o rehabilitar una cuenta y registra la decisión. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.restrict_account(p_user uuid,p_suspend boolean,p_reason text) returns void
language plpgsql security definer set search_path='' as $$ begin
  if not tradenet_private.is_admin() then raise exception 'Solo administradores' using errcode='42501'; end if;
  if p_user is null or p_suspend is null or p_user=auth.uid() or exists(select 1 from tradenet_private.admins where user_id=p_user)
    or p_reason is null or char_length(btrim(p_reason)) not between 3 and 1000 then raise exception 'Acción inválida' using errcode='23514'; end if;
  if p_suspend then
    insert into tradenet_private.account_restrictions(user_id,reason,actor_id) values(p_user,btrim(p_reason),auth.uid())
      on conflict(user_id) do update set reason=excluded.reason,actor_id=excluded.actor_id,created_at=now();
  else delete from tradenet_private.account_restrictions where user_id=p_user; end if;
  insert into tradenet_private.safety_events(actor_id,target_id,action,reason) values(auth.uid(),p_user,case when p_suspend then 'suspend' else 'restore_account' end,btrim(p_reason));
end; $$;
-- Exige administración y motivo para suspender o rehabilitar una cuenta y registra la decisión. El permiso EXECUTE se fija explícitamente más abajo.
create function public.restrict_account(p_user uuid,p_suspend boolean,p_reason text) returns void
language sql security invoker set search_path='' as $$ select tradenet_private.restrict_account(p_user,p_suspend,p_reason); $$;

-- Valida la acción administrativa sobre el reporte y aplica la decisión con su auditoría. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.resolve_safety_report(p_report uuid,p_action text,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare v_report public.safety_reports;
begin
  if not tradenet_private.is_admin() then raise exception 'Solo administradores' using errcode='42501'; end if;
  if p_action is null or p_action not in ('dismissed','hidden','suspended') or p_reason is null or char_length(btrim(p_reason)) not between 3 and 1000 then raise exception 'Acción inválida' using errcode='23514'; end if;
  select * into v_report from public.safety_reports where id=p_report and status='pending' for update;
  if not found then raise exception 'Reporte ya revisado' using errcode='23514'; end if;
  if p_action='hidden' then
    if v_report.target_type<>'product' then raise exception 'Solo publicaciones' using errcode='23514'; end if;
    update public.products set hidden_at=now(),hidden_reason=btrim(p_reason) where id=v_report.target_id;
  elsif p_action='suspended' then perform tradenet_private.restrict_account(v_report.subject_id,true,p_reason); end if;
  update public.safety_reports set status=p_action,reviewed_at=now() where id=p_report;
  insert into tradenet_private.safety_events(actor_id,target_id,action,reason) values(auth.uid(),p_report,p_action,btrim(p_reason));
end; $$;
-- Valida la acción administrativa sobre el reporte y aplica la decisión con su auditoría. El permiso EXECUTE se fija explícitamente más abajo.
create function public.resolve_safety_report(p_report uuid,p_action text,p_reason text) returns void
language sql security invoker set search_path='' as $$ select tradenet_private.resolve_safety_report(p_report,p_action,p_reason); $$;
-- Devuelve únicamente los indicadores de suspensión y administración de la identidad actual. El permiso EXECUTE se fija explícitamente más abajo.
create function public.account_safety_status() returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('suspended',not tradenet_private.account_active((select auth.uid())),'admin',tradenet_private.is_admin());
$$;
-- Expone la posibilidad de contacto con otra cuenta sin devolver contenido privado de sus bloqueos. El permiso EXECUTE se fija explícitamente más abajo.
create function public.contact_status(p_other uuid) returns boolean
language sql stable security invoker set search_path='' as $$
  select tradenet_private.is_confirmed_user() and tradenet_private.contact_allowed((select auth.uid()),p_other);
$$;
-- Genera el resumen de restricciones, publicaciones ocultas y auditoría solo para administración autorizada. Implementación interna: revisar SECURITY y search_path antes de reutilizarla.
create function tradenet_private.safety_admin_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$ begin
  if not tradenet_private.is_admin() then raise exception 'Solo administradores' using errcode='42501'; end if;
  return jsonb_build_object(
    'accounts',coalesce((select jsonb_agg(x) from (select r.user_id,r.reason,r.created_at,p.display_name from tradenet_private.account_restrictions r join public.profiles p on p.id=r.user_id order by r.created_at desc limit 50) x),'[]'::jsonb),
    'products',coalesce((select jsonb_agg(x) from (select id,title,hidden_reason from public.products where hidden_at is not null and deleted_at is null order by hidden_at desc limit 50) x),'[]'::jsonb),
    'events',coalesce((select jsonb_agg(x) from (select actor_id,target_id,action,reason,created_at from tradenet_private.safety_events order by created_at desc,id desc limit 50) x),'[]'::jsonb));
end; $$;
-- Genera el resumen de restricciones, publicaciones ocultas y auditoría solo para administración autorizada. El permiso EXECUTE se fija explícitamente más abajo.
create function public.safety_admin_overview() returns jsonb
language sql stable security invoker set search_path='' as $$ select tradenet_private.safety_admin_overview(); $$;
revoke all on function tradenet_private.safety_admin_overview(),public.safety_admin_overview() from public,anon;
grant execute on function tradenet_private.safety_admin_overview(),public.safety_admin_overview() to authenticated;
revoke all on function tradenet_private.account_active(uuid),tradenet_private.contact_allowed(uuid,uuid),tradenet_private.guard_contact(),tradenet_private.lock_block(),
  tradenet_private.submit_safety_report(text,uuid,text,text),tradenet_private.restrict_account(uuid,boolean,text),tradenet_private.resolve_safety_report(uuid,text,text) from public,anon,authenticated;
grant execute on function tradenet_private.account_active(uuid) to anon,authenticated;
grant execute on function tradenet_private.contact_allowed(uuid,uuid),tradenet_private.submit_safety_report(text,uuid,text,text),
  tradenet_private.restrict_account(uuid,boolean,text),tradenet_private.resolve_safety_report(uuid,text,text) to authenticated;
revoke all on function public.submit_safety_report(text,uuid,text,text),public.restrict_account(uuid,boolean,text),public.resolve_safety_report(uuid,text,text),public.account_safety_status(),public.contact_status(uuid) from public,anon;
grant execute on function public.submit_safety_report(text,uuid,text,text),public.restrict_account(uuid,boolean,text),public.resolve_safety_report(uuid,text,text),public.account_safety_status(),public.contact_status(uuid) to authenticated;
notify pgrst,'reload schema';
