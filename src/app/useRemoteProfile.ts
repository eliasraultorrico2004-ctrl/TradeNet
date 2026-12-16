/**
 * src/app/useRemoteProfile.ts
 * Carga del perfil remoto y renovación de su avatar. Reacciona a cambios de cuenta/perfil y limpia temporizadores y listeners al desmontarse.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useEffect, useState } from "react";
import { getSupabase } from "../lib/supabase/client";
import { createProfileService } from "../lib/supabase/profiles";
import type { RemoteProfile } from "../lib/supabase/profiles";
import { useAuth } from "./useAuth";

/** Obtiene el perfil público cuando cambia la identidad o la revisión del perfil, descartando respuestas antiguas. */
export function useRemoteProfile(id: string | undefined) {
  const { configured, profileRevision } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    id?: string;
    loading: boolean;
    profile: RemoteProfile | null;
    error: string;
  }>({ loading: !!id, profile: null, error: "" });
  useEffect(() => {
    let active = true;
    if (!id || !configured) {
      setState({
        id,
        loading: false,
        profile: null,
        error: configured
          ? ""
          : "La conexión con Supabase no está configurada.",
      });
      return;
    }
    setState((previous) => ({
      id,
      loading: true,
      profile: previous.id === id ? previous.profile : null,
      error: "",
    }));
    void createProfileService(getSupabase())
      .load(id)
      .then((profile) => {
        if (active) setState({ id, loading: false, profile, error: "" });
      })
      .catch(() => {
        if (active)
          setState((previous) => ({
            id,
            loading: false,
            profile: previous.id === id ? previous.profile : null,
            error:
              "No pudimos cargar este perfil. Revisa tu conexión y vuelve a intentar.",
          }));
      });
    return () => {
      active = false;
    };
  }, [id, configured, attempt, profileRevision]);
  return {
    ...(state.id === id ? state : { loading: !!id, profile: null, error: "" }),
    /** Solicita otra carga del recurso actual; la clave de consulta y cuenta determina qué respuesta puede mostrarse. */
    reload: () => setAttempt((value) => value + 1),
  };
}

/** Genera y renueva el enlace temporal del avatar; elimina temporizadores y listeners al desmontarse. */
export function useAvatarUrl(path: string | null | undefined) {
  const [image, setImage] = useState({ path, url: "" });
  useEffect(() => {
    if (!path) {
      setImage({ path, url: "" });
      return;
    }
    let active = true;
    /** Renueva el recurso remoto correspondiente y evita que una respuesta de un perfil anterior se muestre en la cuenta actual. */
    const refresh = () => {
      void createProfileService(getSupabase())
        .avatarUrl(path)
        .then((url) => {
          if (active) setImage({ path, url });
        })
        .catch(() => {
          if (active) setImage({ path, url: "" });
        });
    };
    refresh();
    const timer = window.setInterval(refresh, 45000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [path]);
  return image.path === path ? image.url : "";
}
