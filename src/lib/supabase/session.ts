import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { authErrorMessage } from "./auth-helpers.ts";

export type SessionState = {
  status: "loading" | "ready" | "error";
  session: Session | null;
  error: string;
  recovery: boolean;
};

export function observeSession(
  client: SupabaseClient,
  publish: (state: SessionState) => void,
) {
  let active = true;
  let revision = 0;
  const { data } = client.auth.onAuthStateChange((event, session) => {
    if (!active) return;
    revision++;
    // Keep this callback synchronous. Queries run in React effects, outside the auth lock.
    publish({
      status: "ready",
      session,
      error: "",
      recovery: event === "PASSWORD_RECOVERY",
    });
  });
  const initialRevision = revision;
  void client.auth
    .getSession()
    .then(({ data, error }) => {
      if (!active || revision !== initialRevision) return;
      publish({
        status: error ? "error" : "ready",
        session: data.session,
        error: error ? authErrorMessage(error) : "",
        recovery: false,
      });
    })
    .catch((error: unknown) => {
      if (active && revision === initialRevision)
        publish({
          status: "error",
          session: null,
          error: authErrorMessage(error),
          recovery: false,
        });
    });
  return () => {
    active = false;
    data.subscription.unsubscribe();
  };
}
