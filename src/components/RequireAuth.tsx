/**
 * src/components/RequireAuth.tsx
 * Barrera de navegación privada. Espera sesión, correo confirmado y estado de suspensión; los permisos efectivos siguen siendo RLS y las funciones del servidor.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { useAuth } from "../app/useAuth";
import { Notice } from "./Ui";
import { useSocialQuery } from "../app/useSocial";
import { safetyService } from "../app/useSafety";

/** Espera a restaurar la sesión, exige correo confirmado y conserva el destino interno antes de redirigir al ingreso. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const { pathname } = useLocation();
  if (auth.status === "loading") {
    return (
      <div className="container inner-page">
        <Notice>Restaurando tu sesión…</Notice>
      </div>
    );
  }
  if (auth.status === "error") {
    return (
      <div className="container inner-page">
        <Notice error>{auth.error}</Notice>
        <button
          className="button button-outline"
          onClick={() => window.location.reload()}
        >
          Volver a intentar
        </button>
      </div>
    );
  }
  if (!auth.session) {
    return (
      <Navigate
        replace
        to={`/ingresar?continuar=${encodeURIComponent(pathname)}`}
      />
    );
  }
  if (!auth.session.user.email_confirmed_at) {
    return (
      <div className="container inner-page">
        <Notice>Confirma tu correo para editar tu perfil.</Notice>
        <Link className="button button-dark" to="/ingresar">
          Reenviar confirmación
        </Link>
      </div>
    );
  }
  return <ActiveAccount>{children}</ActiveAccount>;
}
/** Comprueba suspensión mediante el servidor antes de mostrar funciones privadas; falla de forma recuperable si no hay respuesta. */
function ActiveAccount({ children }: { children: ReactNode }) {
  const status = useSocialQuery(
    "account-status",
    () => safetyService().status(),
    15000,
  );
  if (status.loading) {
    return (
      <div className="container inner-page">
        <Notice>Comprobando tu cuenta…</Notice>
      </div>
    );
  }
  if (status.error) {
    return (
      <div className="container inner-page">
        <Notice error>{status.error}</Notice>
        <button className="button button-outline" onClick={status.reload}>
          Reintentar
        </button>
      </div>
    );
  }
  if (status.data?.suspended) {
    return (
      <div className="container inner-page">
        <Notice error>
          Tu cuenta está suspendida. No puedes publicar ni utilizar las
          funciones privadas. Contacta al equipo de TradeNet si necesitas una
          revisión.
        </Notice>
      </div>
    );
  }
  return <>{children}</>;
}
