/**
 * src/components/Safety.tsx
 * Controles de reporte y bloqueo. Presentan formularios y errores; las funciones SQL validan identidad, objetivo, frecuencia y permisos.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../app/useAuth";
import { safetyService } from "../app/useSafety";
import { useSocialQuery } from "../app/useSocial";
import { Dialog, Notice } from "./Ui";
import { rateLimitMessage } from "../lib/rate-limit";

type ReportProps = { type: "product" | "message"; id: string };
/** Muestra el acceso a reportar un objetivo y abre el editor sin enviar nada hasta confirmar el formulario. */
export function ReportControl(props: ReportProps) {
  const { session } = useAuth();
  if (!session) {
    return (
      <Link className="subtle-button" to="/ingresar">
        Ingresar para reportar
      </Link>
    );
  }
  return (
    <ReportEditor
      key={`${session.user.id}:${props.type}:${props.id}`}
      {...props}
    />
  );
}
/** Recoge motivo y detalle del reporte, gestiona el envío y conserva los datos ante errores. */
function ReportEditor({ type, id }: ReportProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState("");
  const [reason, setReason] = useState("fraud");
  const [result, setResult] = useState("");
  const [error, setError] = useState(false);
  return (
    <>
      <button
        type="button"
        className="subtle-button"
        onClick={() => {
          setOpen(true);
          setResult("");
        }}
      >
        Reportar {type === "product" ? "publicación" : "mensaje"}
      </button>
      {!open && result && <Notice>{result}</Notice>}
      {open && (
        <Dialog
          title="Reportar contenido"
          onClose={() => {
            if (!busy) setOpen(false);
          }}
        >
          <form
            className="stack-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              setBusy(true);
              setError(false);
              setResult("");
              try {
                await safetyService().report(type, id, reason, detail);
                setResult("Reporte recibido. Será revisado por moderación.");
                setOpen(false);
                setDetail("");
              } catch (cause) {
                setError(true);
                setResult(
                  rateLimitMessage(cause) ??
                    "No pudimos enviar el reporte. Revisa tu sesión y vuelve a intentar.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="field">
              Motivo
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              >
                <option value="fraud">Posible fraude</option>
                <option value="harassment">Acoso o amenazas</option>
                <option value="prohibited">Contenido prohibido</option>
                <option value="other">Otro motivo</option>
              </select>
            </label>
            <label className="field">
              Detalles
              <textarea
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                maxLength={1000}
                rows={4}
              />
            </label>
            <p className="helper-text">
              Se enviará una copia del contenido reportado para su revisión. Un
              reporte no suspende automáticamente a otra persona.
            </p>
            {error && <Notice error>{result}</Notice>}
            <button className="button button-dark" disabled={busy}>
              Enviar reporte
            </button>
          </form>
        </Dialog>
      )}
    </>
  );
}
type BlockProps = { id: string; onChange?: () => void };
/** Permite abrir la acción de bloqueo con el estado del otro usuario. */
export function BlockControl(props: BlockProps) {
  const { session } = useAuth();
  if (!session || session.user.id === props.id) return null;
  return <BlockEditor key={`${session.user.id}:${props.id}`} {...props} />;
}
/** Confirma el cambio de bloqueo y comunica su resultado sin atribuir permisos al cliente. */
function BlockEditor({ id, onChange }: BlockProps) {
  const resource = useSocialQuery(
    `block:${id}`,
    () => safetyService().blocked(id),
    15000,
  );
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const blocked = resource.data === true;
  return (
    <div className="safety-control">
      <button
        type="button"
        className="subtle-button"
        disabled={resource.loading || busy || !!resource.error}
        onClick={() => setConfirm(true)}
      >
        {blocked ? "Desbloquear usuario" : "Bloquear usuario"}
      </button>
      {(error || resource.error) && (
        <Notice error>{error || resource.error}</Notice>
      )}
      {confirm && (
        <Dialog
          title={blocked ? "Desbloquear usuario" : "Bloquear usuario"}
          onClose={() => {
            if (!busy) setConfirm(false);
          }}
        >
          <p>
            {blocked
              ? "Podrán volver a contactarse si la cuenta está disponible."
              : "Se impedirán nuevos mensajes entre ambos. El historial se conservará para poder revisarlo o reportarlo."}
          </p>
          <button
            className="button button-dark"
            disabled={busy}
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              setError("");
              try {
                await safetyService().block(id, !blocked);
                resource.reload();
                onChange?.();
                setConfirm(false);
              } catch {
                setError("No pudimos cambiar el bloqueo.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Confirmar
          </button>
        </Dialog>
      )}
    </div>
  );
}
