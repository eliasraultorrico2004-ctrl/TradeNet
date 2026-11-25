import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabase } from "../lib/supabase/client";
import { createSocialService, socialError } from "../lib/supabase/social";
import { useAuth } from "./useAuth";

export const socialService = () => createSocialService(getSupabase());
// Payload-free invalidation: no account data is held outside account-keyed hooks.
const favoriteEvent = "tradenet:favorites-changed";
export const refreshFavorites = () =>
  window.dispatchEvent(new Event(favoriteEvent));
export function useSocialQuery<T>(
  key: string,
  load: () => Promise<T>,
  interval = 15000,
  favorites = false,
) {
  const { session, configured } = useAuth();
  const identity = `${session?.user.id ?? "visitor"}:${key}`;
  const loader = useRef(load);
  loader.current = load;
  const trigger = useRef<() => void>(() => {});
  const reload = useCallback(() => trigger.current(), []);
  const [state, setState] = useState<{
    identity: string;
    data: T | null;
    error: string;
    loading: boolean;
  }>({ identity, data: null, error: "", loading: true });
  useEffect(() => {
    let active = true;
    let running = false;
    let again = false;
    const refresh = async () => {
      if (!configured || !session) {
        setState({
          identity,
          data: null,
          error: "Ingresa para continuar.",
          loading: false,
        });
        return;
      }
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        const data = await loader.current();
        if (active) setState({ identity, data, error: "", loading: false });
      } catch (error) {
        if (active)
          setState((old) => ({
            identity,
            data: old.identity === identity ? old.data : null,
            error: socialError(error),
            loading: false,
          }));
      } finally {
        running = false;
        if (active && again) {
          again = false;
          void refresh();
        }
      }
    };
    trigger.current = () => void refresh();
    void refresh();
    const visibleRefresh = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(visibleRefresh, interval);
    window.addEventListener("focus", visibleRefresh);
    document.addEventListener("visibilitychange", visibleRefresh);
    if (favorites) window.addEventListener(favoriteEvent, visibleRefresh);
    return () => {
      active = false;
      trigger.current = () => {};
      clearInterval(timer);
      window.removeEventListener("focus", visibleRefresh);
      document.removeEventListener("visibilitychange", visibleRefresh);
      window.removeEventListener(favoriteEvent, visibleRefresh);
    };
  }, [identity, configured, !!session, interval, favorites]);
  const current =
    state.identity === identity
      ? state
      : { data: null, loading: true, error: "" };
  return {
    data: current.data,
    loading: current.loading,
    error: current.error,
    reload,
  };
}

export function useFavoriteSet(ids: string[]) {
  const { session } = useAuth();
  const key = [...new Set(ids)].sort().join(",");
  return useSocialQuery(
    `hearts:${key}`,
    () =>
      session
        ? socialService().favoriteIds(
            session.user.id,
            key ? key.split(",") : [],
          )
        : Promise.resolve([]),
    30000,
    true,
  );
}
