/**
 * src/lib/supabase/storage.ts
 * Funciones auxiliares de Storage para cargas procesadas y enlaces temporales. Los buckets privados y sus políticas determinan qué archivo puede leerse.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { getSupabase } from "./client";
import { uploadProcessedImage } from "./image-upload";

export const storageBuckets = {
  products: "product-images",
  avatars: "avatars",
} as const;
const extensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** Sube una foto a través del flujo de procesamiento autorizado, sin confiar en el tipo declarado por el navegador. */
export async function uploadProductImage(
  productId: string,
  file: File,
  position: number,
) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      productId,
    )
  )
    throw new Error("Identificador de publicación inválido.");
  if (!Number.isInteger(position) || position < 0 || position > 4)
    throw new Error("La posición de la foto debe estar entre 0 y 4.");
  if (!extensions[file.type] || file.size === 0 || file.size > 5 * 1024 * 1024)
    throw new Error("Usa una imagen JPEG, PNG o WebP de hasta 5 MB.");
  const client = getSupabase();
  const identity = await client.auth.getUser();
  if (identity.error || !identity.data.user)
    throw new Error("Inicia sesión antes de subir una foto.");
  const path = await uploadProcessedImage(
    client,
    "product-images",
    file,
    productId,
  );
  const image = await client
    .from("product_images")
    .insert({ product_id: productId, storage_path: path, position })
    .select()
    .single();
  if (image.error) {
    const cleanup = await client.storage
      .from(storageBuckets.products)
      .remove([path]);
    if (cleanup.error)
      throw new Error(
        "No se pudo vincular la foto. Quedó un archivo propio pendiente de limpieza en Storage.",
      );
    throw image.error;
  }
  return image.data;
}

/** Genera la URL de lectura temporal para el archivo y bucket solicitados bajo sus políticas. */
export async function createAssetUrl(
  bucket: (typeof storageBuckets)[keyof typeof storageBuckets],
  path: string,
) {
  // A previously issued URL remains usable for up to 60 seconds after visibility changes.
  const result = await getSupabase()
    .storage.from(bucket)
    .createSignedUrl(path, 60);
  if (result.error) throw result.error;
  return result.data.signedUrl;
}
