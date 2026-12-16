/**
 * src/lib/supabase/image-upload.ts
 * Cliente de la Edge Function process-image. Envía FormData con la sesión vigente y traduce errores de formato, cuota y frecuencia a la interfaz.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { rateLimitMessage } from "../rate-limit.ts";
export class ImageUploadError extends Error {}

/** Envía la imagen a process-image y comprueba la ruta devuelta; traduce cuotas y errores a mensajes de la interfaz. */
export async function uploadProcessedImage(
  client: SupabaseClient<Database>,
  bucket: "avatars" | "product-images",
  file: File,
  productId?: string,
) {
  const body = new FormData();
  body.append("bucket", bucket);
  body.append("file", file);
  if (productId) body.append("product_id", productId);
  const result = await client.functions.invoke("process-image", { body });
  if (result.error) {
    let message =
      "No pudimos preparar la imagen. Revisa tu conexión o la cuota de tu cuenta.";
    try {
      const response = result.error.context;
      if (response instanceof Response) {
        const data = await response.json();
        message =
          rateLimitMessage(data) ??
          (typeof data.error === "string" ? data.error : message);
      }
    } catch {
      /* generic message */
    }
    throw new ImageUploadError(message);
  }
  if (typeof result.data?.path !== "string") {
    throw new ImageUploadError("La carga no devolvió una imagen válida.");
  }
  return result.data.path as string;
}
