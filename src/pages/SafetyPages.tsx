/**
 * src/pages/SafetyPages.tsx
 * Pantallas reales de bloqueos y moderación. Cargan reportes paginados, muestran evidencia y coordinan decisiones administrativas con motivo y auditoría.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useState } from "react";
import { useSocialQuery } from "../app/useSocial";
import { safetyService } from "../app/useSafety";
import { BlockControl } from "../components/Safety";
import { Dialog, Notice, PageHeading } from "../components/Ui";
import { Pagination, ResourceState } from "../components/Listing";
import type { Json } from "../lib/supabase/database.types";

const labels: Record<string, string> = {
  fraud: "Posible fraude",
  harassment: "Acoso o amenazas",
  prohibited: "Contenido prohibido",
  other: "Otro motivo",
  pending: "Pendiente",
  dismissed: "Descartado",
  hidden: "Publicación oculta",
  suspended: "Cuenta suspendida",
  suspend: "Suspensión de cuenta",
  restore_account: "Restauración de cuenta",
  grant_admin: "Asignación de moderación",
};
/** Convierte la evidencia de un reporte en texto para revisión, sin interpretar HTML aportado por usuarios. */
function evidenceText(value: Json) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "Contenido no disponible";
  }
  return [value.title, value.description, value.body]
    .filter((x) => typeof x === "string")
    .join("\n\n");
}

/** Carga y administra la lista privada de usuarios bloqueados. */
export function BlocksPage() {
  const blocks = useSocialQuery("blocks", () => safetyService().blocks());
  const usage = useSocialQuery("image-usage", () => safetyService().usage());
  return (
    <>
      <PageHeading
        title="Seguridad de tu cuenta"
        description="Administra contactos bloqueados y revisa tu espacio de imágenes."
      />
      <h2>Imágenes</h2>
      <ResourceState {...usage} />
      {usage.data && (
        <p>
          {usage.data.files}/{usage.data.max_files} archivos ·{" "}
          {(usage.data.bytes / 1048576).toFixed(1)}/
          {usage.data.max_bytes / 1048576} MB utilizados. Incluye fotos aún no
          vinculadas.
        </p>
      )}
      <h2>Usuarios bloqueados</h2>
      <ResourceState {...blocks} />
      {blocks.data?.length === 0 && <p>No tienes contactos bloqueados.</p>}
      {blocks.data?.map((row) => (
        <article className="panel" key={row.blocked_id}>
          <p>{row.name}</p>
          <BlockControl id={row.blocked_id} onChange={blocks.reload} />
        </article>
      ))}
    </>
  );
}
/** Verifica el estado administrativo del servidor antes de mostrar el panel de moderación. */
export function SafetyAdminPage() {
  const status = useSocialQuery("admin-status", () => safetyService().status());
  if (status.loading || status.error) {
    return (
      <div className="container inner-page">
        <ResourceState {...status} />
      </div>
    );
  }
  if (!status.data?.admin) {
    return (
      <div className="container inner-page">
        <Notice error>Esta sección requiere permisos de moderación.</Notice>
      </div>
    );
  }
  return <AdminPanel />;
}
type Action = { title: string; run: (reason: string) => Promise<void> };
/** Carga reportes y resumen y solicita acciones con motivo y resultado recuperable. */
function AdminPanel() {
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState("pending");
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const reports = useSocialQuery(`reports:${filter}:${page}`, () =>
    safetyService().reports(page, filter),
  );
  const overview = useSocialQuery("safety-overview", () =>
    safetyService().overview(),
  );
  /** Selecciona el objetivo y acción del diálogo de moderación antes de enviarlos al servidor. */
  const choose = (value: Action) => {
    setReason("");
    setError("");
    setAction(value);
  };
  return (
    <div className="container inner-page safety-admin">
      <PageHeading
        title="Moderación"
        description="Revisa contenido reportado y administra restricciones con motivos registrados."
      />
      <label className="field moderation-filter">
        Estado
        <select
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="pending">Pendientes</option>
          <option value="all">Todos</option>
          <option value="dismissed">Descartados</option>
          <option value="hidden">Ocultos</option>
          <option value="suspended">Cuenta suspendida</option>
        </select>
      </label>
      <ResourceState {...reports} />
      {reports.data?.items.length === 0 && (
        <p>No hay reportes en esta vista.</p>
      )}
      {reports.data?.items.map((r) => (
        <article className="panel safety-report" key={r.id}>
          <h2>
            {r.target_type === "product"
              ? "Publicación reportada"
              : "Mensaje reportado"}
          </h2>
          <p>
            Motivo: {labels[r.reason] ?? r.reason} · Estado:{" "}
            {labels[r.status] ?? r.status}
          </p>
          <p>{r.detail}</p>
          <h3>Contenido reportado</h3>
          <p className="report-evidence">{evidenceText(r.evidence)}</p>
          <p className="helper-text">Cuenta: {r.subjectName}</p>
          {r.status === "pending" && (
            <div className="safety-actions">
              <button
                className="button button-outline button-small"
                onClick={() =>
                  choose({
                    title: "Descartar reporte",
                    /** Ejecuta la acción administrativa seleccionada mediante el servicio y propaga el resultado al diálogo que la controla. */
                    run: (reason) =>
                      safetyService().resolve(r.id, "dismissed", reason),
                  })
                }
              >
                Descartar
              </button>
              {r.target_type === "product" && (
                <button
                  className="button button-outline button-small"
                  onClick={() =>
                    choose({
                      title: "Ocultar publicación",
                      /** Ejecuta la acción administrativa seleccionada mediante el servicio y propaga el resultado al diálogo que la controla. */
                      run: (reason) =>
                        safetyService().resolve(r.id, "hidden", reason),
                    })
                  }
                >
                  Ocultar publicación
                </button>
              )}
              <button
                className="button button-outline button-small"
                onClick={() =>
                  choose({
                    title: "Suspender cuenta",
                    /** Ejecuta la acción administrativa seleccionada mediante el servicio y propaga el resultado al diálogo que la controla. */
                    run: (reason) =>
                      safetyService().resolve(r.id, "suspended", reason),
                  })
                }
              >
                Suspender cuenta
              </button>
            </div>
          )}
        </article>
      ))}
      {reports.data && (
        <Pagination page={page} count={reports.data.count} change={setPage} />
      )}
      <ResourceState {...overview} />
      <h2>Cuentas suspendidas</h2>
      {overview.data?.accounts.length === 0 && (
        <p>No hay cuentas suspendidas.</p>
      )}
      {overview.data?.accounts.map((row) => (
        <article className="panel" key={row.user_id}>
          <h3>{row.display_name}</h3>
          <p>{row.reason}</p>
          <button
            className="button button-outline button-small"
            onClick={() =>
              choose({
                title: "Restaurar cuenta",
                /** Ejecuta la acción administrativa seleccionada mediante el servicio y propaga el resultado al diálogo que la controla. */
                run: (reason) =>
                  safetyService().restrict(row.user_id, false, reason),
              })
            }
          >
            Restaurar cuenta
          </button>
        </article>
      ))}
      <h2>Publicaciones ocultas</h2>
      {overview.data?.products.length === 0 && (
        <p>No hay publicaciones ocultas.</p>
      )}
      {overview.data?.products.map((row) => (
        <article className="panel" key={row.id}>
          <h3>{row.title}</h3>
          <p>{row.hidden_reason}</p>
          <button
            className="button button-outline button-small"
            onClick={() =>
              choose({
                title: "Restaurar publicación",
                /** Ejecuta la acción administrativa seleccionada mediante el servicio y propaga el resultado al diálogo que la controla. */
                run: (reason) => safetyService().restore(row.id, reason),
              })
            }
          >
            Restaurar publicación
          </button>
        </article>
      ))}
      <h2>Últimas acciones</h2>
      {overview.data?.events.map((row, i) => (
        <p key={`${row.created_at}:${i}`}>
          {labels[row.action] ?? row.action} · {row.reason} ·{" "}
          {new Date(row.created_at).toLocaleString("es-BO")}
        </p>
      ))}
      {action && (
        <Dialog
          title={action.title}
          onClose={() => {
            if (!busy) setAction(null);
          }}
        >
          <form
            className="stack-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              setBusy(true);
              setError("");
              try {
                await action.run(reason.trim());
                setAction(null);
                reports.reload();
                overview.reload();
              } catch {
                setError(
                  "No se pudo completar la acción. Revisa tus permisos o actualiza los reportes.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Motivo de la decisión
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                minLength={3}
                maxLength={1000}
                rows={4}
              />
            </label>
            <p>La decisión quedará registrada en la auditoría.</p>
            {error && <Notice error>{error}</Notice>}
            <button
              className="button button-dark"
              disabled={busy || reason.trim().length < 3}
            >
              Confirmar acción
            </button>
          </form>
        </Dialog>
      )}
    </div>
  );
}
