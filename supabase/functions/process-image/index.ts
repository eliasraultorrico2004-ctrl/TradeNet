import { createClient } from "@supabase/supabase-js";
import { initializeImageMagick } from "@imagemagick/magick-wasm";
import { processImage } from "./processor.ts";

const wasm = await Deno.readFile(
  new URL(import.meta.resolve("@imagemagick/magick-wasm/magick.wasm")),
);
await initializeImageMagick(wasm);
const url = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const allowed = (Deno.env.get("IMAGE_ALLOWED_ORIGINS") ??
  "http://127.0.0.1:5173,http://localhost:5173").split(",").map((x) =>
    x.trim()
  );
Deno.serve(async (req: Request) => {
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
  };
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }
  if (req.method !== "POST") {
    return reply({ error: "Método no permitido" }, 405);
  }
  if (origin && !allowed.includes(origin)) {
    return reply({ error: "Origen no permitido" }, 403);
  }
  const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) {
    return reply({ error: "Inicia sesión para subir imágenes." }, 401);
  }
  const { data: identity, error: authError } = await admin.auth.getUser(token);
  if (authError || !identity.user?.email_confirmed_at) {
    return reply({ error: "Necesitas una cuenta confirmada." }, 401);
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
    const form = await new Response(bytes, {
      headers: { "Content-Type": req.headers.get("Content-Type") ?? "" },
    }).formData();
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
      output = processImage(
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
});
