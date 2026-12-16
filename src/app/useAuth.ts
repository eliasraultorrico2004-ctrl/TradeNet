/**
 * src/app/useAuth.ts
 * Contrato del contexto de autenticación y acceso desde hooks. Mantiene la definición del contexto separada del proveedor para Fast Refresh.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { createContext, useContext } from "react";
import type { SessionState } from "../lib/supabase/session";

export type AuthState = SessionState & {
  configured: boolean;
  callbackError: string | null;
  clearCallbackError: () => void;
  signOut: () => Promise<void>;
  finishRecovery: () => void;
  profileRevision: number;
  refreshProfile: () => void;
};
export const AuthContext = createContext<AuthState | null>(null);
/** Lee el contexto compartido y detecta si se utiliza fuera del proveedor de autenticación. */
export function useAuth() {
  const state = useContext(AuthContext);
  if (!state) throw new Error("Falta AuthProvider");
  return state;
}
