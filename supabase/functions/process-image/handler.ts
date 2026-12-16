/**
 * supabase/functions/process-image/handler.ts
 * Handler HTTP inyectable de la Edge Function. Valida origen, JWT confirmado, frecuencia y tamaño antes de procesar y almacenar el archivo.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

/** Construye el handler con cliente de servidor y procesador inyectados, para probar la autorización sin servicios externos. */
export function createImageHandler(
  admin: SupabaseClient,
  allowed: string[],
  processImage: (bytes: Uint8Array, avatar: boolean) => Promise<Uint8Array>,
) {
  return async (req: Request) => {
    const origin = req.headers.get("Origin") ?? "";
    const headers = {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Vary": "Origin",
      "Access-Control-Allow-Origin": allowed.includes(origin)
        ? origin
        : allowed[0],
      "Access-Control-Allow-Headers":
        "authorization, apikey, content-type, x-client-info",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Expose-Headers": "Retry-After",
    };
    /** Construye una respuesta JSON con CORS y cabeceras sin caché; permite añadir Retry-After al rechazar por frecuencia. */
    const reply = (
      body: unknown,
      status = 200,
      extra: Record<string, string> = {},
    ) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...headers, ...extra },
      });
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }
    if (req.method !== "POST") {
      return reply({ error: "Método no permitido" }, 405);
    }
    if (origin && !allowed.includes(origin)) {
      return reply({ error: "Origen no permitido" }, 403);
    }
    const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)
      ?.[1];
    if (!token) {
      return reply({ error: "Inicia sesión para subir imágenes." }, 401);
    }
    const { data: identity, error: authError } = await admin.auth.getUser(
      token,
    );
    if (authError || !identity.user?.email_confirmed_at) {
      return reply({ error: "Necesitas una cuenta confirmada." }, 401);
    }
    // Reserve an attempt before reading the body or running WASM; failure is closed.
    try {
      const limit = await admin.rpc("consume_image_rate_limit", {
        p_user: identity.user.id,
      });
      if (limit.error) {
        return reply({
          error: limit.error.code === "42501"
            ? "Cuenta no disponible."
            : "No pudimos verificar el límite de cargas. Intenta más tarde.",
        }, limit.error.code === "42501" ? 403 : 503);
      }
      if (
        !Number.isInteger(limit.data) || limit.data < 0 || limit.data > 3600
      ) {
        return reply({
          error: "No pudimos verificar el límite de cargas. Intenta más tarde.",
        }, 503);
      }
      if (limit.data > 0) {
        return reply(
          {
            code: "rate_limited",
            error:
              "Alcanzaste el límite de cargas. Espera antes de volver a intentar.",
            retryAfter: limit.data,
          },
          429,
          { "Retry-After": String(limit.data) },
        );
      }
    } catch {
      return reply({
        error: "No pudimos verificar el límite de cargas. Intenta más tarde.",
      }, 503);
    }
    let path: string | undefined;
    let bucket: string | undefined;
    try {
      // Bound the stream even if Content-Length is absent or forged.
      const chunks: Uint8Array[] = [];
      let size = 0;
      const reader = req.body?.getReader();
      if (!reader) return reply({ error: "Falta la imagen." }, 400);
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        size += next.value.length;
        if (size > 5308416) {
          await reader.cancel();
          return reply({ error: "La imagen supera 5 MB." }, 413);
        }
        chunks.push(next.value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      let form: FormData;
      try {
        form = await new Response(bytes, {
          headers: { "Content-Type": req.headers.get("Content-Type") ?? "" },
        }).formData();
      } catch {
        return reply({ error: "La solicitud de imagen no es válida." }, 400);
      }
      bucket = String(form.get("bucket") ?? "");
      if (!["avatars", "product-images"].includes(bucket)) {
        return reply({ error: "Destino inválido." }, 400);
      }
      const product = bucket === "product-images"
        ? String(form.get("product_id") ?? "")
        : null;
      if (product !== null && !/^[0-9a-f-]{36}$/i.test(product)) {
        return reply({ error: "Publicación inválida." }, 400);
      }
      const file = form.get("file");
      if (!(file instanceof File)) {
        return reply({ error: "Falta la imagen." }, 400);
      }
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        return reply({ error: "Usa JPEG, PNG o WebP." }, 400);
      }
      let output: Uint8Array;
      try {
        output = await processImage(
          new Uint8Array(await file.arrayBuffer()),
          bucket === "avatars",
        );
      } catch {
        return reply({
          error:
            "La foto no es válida. Usa JPEG, PNG o WebP de hasta 5 MB y 20 megapíxeles.",
        }, 400);
      }
      const reserved = await admin.rpc("reserve_image_upload", {
        p_user: identity.user.id,
        p_bucket: bucket,
        p_product: product,
        p_bytes: output.length,
      });
      if (reserved.error) {
        return reply({
          error: reserved.error.code === "54000"
            ? "Alcanzaste la cuota de imágenes de tu cuenta."
            : "No puedes subir imágenes a este destino.",
        }, reserved.error.code === "54000" ? 409 : 403);
      }
      path = reserved.data as string;
      const uploaded = await admin.storage.from(bucket).upload(path, output, {
        contentType: "image/webp",
        upsert: false,
        cacheControl: "60",
      });
      if (uploaded.error) throw uploaded.error;
      return reply({ path, bytes: output.length, contentType: "image/webp" });
    } catch {
      if (path && bucket) {
        await admin.rpc("cancel_image_upload", {
          p_bucket: bucket,
          p_path: path,
        });
      }
      return reply(
        { error: "No pudimos guardar la imagen. Intenta de nuevo." },
        500,
      );
    }
  };
}
