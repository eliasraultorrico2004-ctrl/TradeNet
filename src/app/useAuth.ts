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
export function useAuth() {
  const state = useContext(AuthContext);
  if (!state) throw new Error("Falta AuthProvider");
  return state;
}
