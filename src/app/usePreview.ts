/**
 * src/app/usePreview.ts
 * Acceso al contexto de demostración histórica. Las rutas reales utilizan los servicios de Supabase, no este estado temporal.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { createContext, useContext } from "react";
import type { PreviewState } from "./usePreviewState";

export const PreviewContext = createContext<PreviewState | null>(null);

/** Lee el contexto de demostración y evita utilizarlo sin PreviewProvider. */
export function usePreview() {
  const state = useContext(PreviewContext);
  if (!state) throw new Error("Falta PreviewProvider");
  return state;
}
