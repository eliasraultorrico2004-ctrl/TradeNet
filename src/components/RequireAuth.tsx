import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { useAuth } from "../app/useAuth";
import { Notice } from "./Ui";

export function RequireAuth({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const { pathname } = useLocation();
  if (auth.status === "loading")
    return (
      <div className="container inner-page">
        <Notice>Restaurando tu sesión…</Notice>
      </div>
    );
  if (auth.status === "error")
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
  if (!auth.session)
    return (
      <Navigate
        replace
        to={`/ingresar?continuar=${encodeURIComponent(pathname)}`}
      />
    );
  if (!auth.session.user.email_confirmed_at)
    return (
      <div className="container inner-page">
        <Notice>Confirma tu correo para editar tu perfil.</Notice>
        <Link className="button button-dark" to="/ingresar">
          Reenviar confirmación
        </Link>
      </div>
    );
  return <>{children}</>;
}
