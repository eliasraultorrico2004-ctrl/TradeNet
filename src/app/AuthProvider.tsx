/**
 * src/app/AuthProvider.tsx
 * Estado compartido de autenticación. observeSession restaura y escucha la sesión del SDK; los efectos resuelven recuperación y errores de enlaces de correo.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { getSupabase, supabaseConfiguration } from "../lib/supabase/client";
import { callbackErrorFromUrl } from "../lib/supabase/auth-helpers";
import { createAccountService } from "../lib/supabase/accounts";
import { observeSession } from "../lib/supabase/session";
import type { SessionState } from "../lib/supabase/session";
import { AuthContext } from "./useAuth";

/** Publica la sesión y las acciones de cuenta. Se suscribe a Auth y elimina la suscripción al desmontarse. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = supabaseConfiguration.status === "ready";
  const [state, setState] = useState<SessionState>({
    status: configured ? "loading" : "error",
    session: null,
    error:
      supabaseConfiguration.status === "ready"
        ? ""
        : supabaseConfiguration.message,
    recovery: false,
  });
  const [callbackError, setCallbackError] = useState(() =>
    callbackErrorFromUrl(window.location.href),
  );
  const [profileRevision, setProfileRevision] = useState(0);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if (!configured) return;
    return observeSession(getSupabase(), setState);
  }, [configured]);
  useEffect(() => {
    if (state.recovery && state.session) {
      if (pathname !== "/actualizar-contrasena")
        navigate("/actualizar-contrasena", { replace: true });
      setState((previous) => ({ ...previous, recovery: false }));
    }
  }, [state.recovery, state.session, pathname, navigate]);
  useEffect(() => {
    if (!callbackError) return;
    // Remove callback errors/tokens from history, including expired links sent to the site root.
    navigate(
      pathname === "/actualizar-contrasena" ? pathname : "/confirmar-correo",
      { replace: true },
    );
  }, [callbackError, navigate]);
  return (
    <AuthContext.Provider
      value={{
        ...state,
        configured,
        callbackError,
        /** Limpia el aviso de un enlace de Auth ya atendido, sin conservar sus parámetros sensibles. */
        clearCallbackError: () => setCallbackError(null),
        profileRevision,
        /** Incrementa la revisión compartida para que el nombre y avatar guardados vuelvan a consultarse. */
        refreshProfile: () => setProfileRevision((value) => value + 1),
        /** Cierra la sesión local mediante el SDK y propaga sus errores para que la interfaz pueda reintentar. */
        signOut: async () => {
          await createAccountService(getSupabase()).signOut();
        },
        /** Finaliza el estado local de recuperación después de actualizar la contraseña. */
        finishRecovery: () =>
          setState((previous) => ({ ...previous, recovery: false })),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
