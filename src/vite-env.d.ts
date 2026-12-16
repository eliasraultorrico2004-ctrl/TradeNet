/**
 * src/vite-env.d.ts
 * Declaraciones de TypeScript para Vite e import.meta.env. Describe valores disponibles durante la compilación; no almacena su contenido.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}
