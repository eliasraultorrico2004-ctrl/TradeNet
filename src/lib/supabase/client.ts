/**
 * src/lib/supabase/client.ts
 * Configuración y cliente único del navegador. Solo admite URL y clave publicable; la sesión del SDK determina el usuario de cada petición.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { readSupabaseConfiguration } from "./configuration";

export const supabaseConfiguration = readSupabaseConfiguration(import.meta.env);
let client: SupabaseClient<Database> | undefined;

/** Devuelve la instancia única o explica que falta configuración; no crea un cliente privilegiado. */
export function getSupabase(): SupabaseClient<Database> {
  if (supabaseConfiguration.status !== "ready")
    throw new Error(supabaseConfiguration.message);
  client ??= createClient<Database>(
    supabaseConfiguration.url,
    supabaseConfiguration.publishableKey,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    },
  );
  return client;
}
