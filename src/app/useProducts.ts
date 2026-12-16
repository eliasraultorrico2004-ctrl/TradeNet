/**
 * src/app/useProducts.ts
 * Consultas de productos y URLs firmadas de imágenes. Cada recurso se identifica por consulta y cuenta para evitar reutilizar datos de otra sesión.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useEffect, useRef, useState } from "react";
import { useAuth } from "./useAuth";
import { getSupabase } from "../lib/supabase/client";
import { createProductService, listingError } from "../lib/supabase/products";

/** Carga un recurso con clave de consulta y cuenta. Ignora respuestas antiguas y expone carga, error y reintento. */
export function useProductResource<T>(key: string, load: () => Promise<T>) {
  const { session, configured } = useAuth();
  const loader = useRef(load);
  loader.current = load;
  const [attempt, setAttempt] = useState(0);
  const identity = `${key}:${session?.user.id ?? "visitor"}`;
  // La identidad forma parte del resultado: una respuesta de otra cuenta nunca se presenta.
  const [state, setState] = useState<{
    key: string;
    data: T | null;
    loading: boolean;
    error: string;
  }>({ key: identity, data: null, loading: true, error: "" });
  useEffect(() => {
    let active = true;
    // No se cancela la petición del SDK; el cierre invalida sus efectos al cambiar clave o sesión.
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
    /** Solicita otra carga del recurso actual; la clave de consulta y cuenta determina qué respuesta puede mostrarse. */
    reload: () => setAttempt((value) => value + 1),
  };
}

/** Crea el servicio de publicaciones con el cliente Supabase compartido del navegador. */
export const productService = () => createProductService(getSupabase());

/** Firma las rutas de fotos sin duplicados y renueva sus URLs de 60 segundos cada 45 segundos o al recuperar foco. */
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
    /** Renueva los enlaces firmados de este conjunto de fotos e ignora resultados si cambió la cuenta o la consulta. */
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
    // Renovar antes de los 60 s de expiración evita que una foto válida desaparezca al leer.
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [key, identity, attempt]);
  return {
    urls: state.identity === identity ? state.urls : {},
    /** Solicita otra carga del recurso actual; la clave de consulta y cuenta determina qué respuesta puede mostrarse. */
    reload: () => setAttempt((value) => value + 1),
  };
}
