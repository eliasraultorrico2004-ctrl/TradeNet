/**
 * supabase/functions/process-image/index.ts
 * Entrada Deno de process-image. Inicializa WASM y dependencias del servidor y entrega peticiones al handler; la clave administrativa no llega al navegador.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { createClient } from "@supabase/supabase-js";
import { initializeImageMagick } from "@imagemagick/magick-wasm";
import { processImage } from "./processor.ts";
import { createImageHandler } from "./handler.ts";

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  {
    auth: { persistSession: false, autoRefreshToken: false },
  },
);
const allowed = (Deno.env.get("IMAGE_ALLOWED_ORIGINS") ??
  "http://127.0.0.1:5173,http://localhost:5173").split(",").map((value) =>
    value.trim()
  );
let initialized: Promise<void> | undefined;
/** Inicializa las dependencias de procesamiento antes de aceptar solicitudes de imágenes. */
async function prepare(bytes: Uint8Array, avatar: boolean) {
  initialized ??= Deno.readFile(
    new URL(import.meta.resolve("@imagemagick/magick-wasm/magick.wasm")),
  )
    .then((wasm) => initializeImageMagick(wasm)).catch((error) => {
      initialized = undefined;
      throw error;
    });
  await initialized;
  return processImage(bytes, avatar);
}
Deno.serve(createImageHandler(admin, allowed, prepare));
