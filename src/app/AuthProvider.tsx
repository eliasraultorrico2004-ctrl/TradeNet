import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { getSupabase, supabaseConfiguration } from "../lib/supabase/client";
import { callbackErrorFromUrl } from "../lib/supabase/auth-helpers";
import { createAccountService } from "../lib/supabase/accounts";
import { observeSession } from "../lib/supabase/session";
import type { SessionState } from "../lib/supabase/session";
import { AuthContext } from "./useAuth";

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
        clearCallbackError: () => setCallbackError(null),
        profileRevision,
        refreshProfile: () => setProfileRevision((value) => value + 1),
        signOut: async () => {
          await createAccountService(getSupabase()).signOut();
        },
        finishRecovery: () =>
          setState((previous) => ({ ...previous, recovery: false })),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
