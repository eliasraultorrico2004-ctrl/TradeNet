/**
 * src/app/PreviewContext.tsx
 * Proveedor de la demostración histórica en memoria. No se monta desde App ni representa persistencia o permisos reales de Supabase.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import type { ReactNode } from "react";
import { PreviewContext } from "./usePreview";
import { usePreviewState } from "./usePreviewState";

/** Inyecta el estado temporal de la demostración para sus componentes históricos. */
export function PreviewProvider({ children }: { children: ReactNode }) {
  const state = usePreviewState();
  return (
    <PreviewContext.Provider value={state}>{children}</PreviewContext.Provider>
  );
}
