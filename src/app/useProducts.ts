import { useEffect, useRef, useState } from "react";
import { useAuth } from "./useAuth";
import { getSupabase } from "../lib/supabase/client";
import { createProductService, listingError } from "../lib/supabase/products";

export function useProductResource<T>(key: string, load: () => Promise<T>) {
  const { session, configured } = useAuth();
  const loader = useRef(load);
  loader.current = load;
  const [attempt, setAttempt] = useState(0);
  const identity = `${key}:${session?.user.id ?? "visitor"}`;
  const [state, setState] = useState<{
    key: string;
    data: T | null;
    loading: boolean;
    error: string;
  }>({ key: identity, data: null, loading: true, error: "" });
  useEffect(() => {
    let active = true;
    setState({ key: identity, data: null, loading: true, error: "" });
    if (!configured) {
      setState({
        key: identity,
        data: null,
        loading: false,
        error: "Configura la conexión con Supabase para cargar el catálogo.",
      });
      return;
    }
    void loader
      .current()
      .then((data) => {
        if (active)
          setState({ key: identity, data, loading: false, error: "" });
      })
      .catch((error) => {
        if (active)
          setState({
            key: identity,
            data: null,
            loading: false,
            error: listingError(error),
          });
      });
    return () => {
      active = false;
    };
  }, [identity, configured, attempt]);
  const current =
    state.key === identity ? state : { data: null, loading: true, error: "" };
  return {
    data: current.data,
    loading: current.loading,
    error: current.error,
    reload: () => setAttempt((value) => value + 1),
  };
}

export const productService = () => createProductService(getSupabase());

export function useProductImageUrls(paths: string[]) {
  const key = [...new Set(paths)].sort().join("|");
  const { session } = useAuth();
  const identity = `${session?.user.id ?? "visitor"}:${key}`;
  const [state, setState] = useState({
    identity,
    urls: {} as Record<string, string>,
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!key) return;
    let active = true;
    const refresh = () =>
      void productService()
        .imageUrls(key.split("|"))
        .then((urls) => {
          if (active) setState({ identity, urls });
        })
        .catch(() => {
          if (active) setState({ identity, urls: {} });
        });
    refresh();
    const interval = window.setInterval(refresh, 45000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [key, identity, attempt]);
  return {
    urls: state.identity === identity ? state.urls : {},
    reload: () => setAttempt((value) => value + 1),
  };
}
