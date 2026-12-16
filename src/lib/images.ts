/**
 * src/lib/images.ts
 * Lectura local de una imagen para previsualización. La validación definitiva y el reprocesamiento se realizan en process-image, no en FileReader.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
/** Lee un File como URL local para la vista previa; el resultado no autoriza su subida ni reemplaza la validación del servidor. */
export async function readImage(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Elige imágenes JPEG, PNG o WebP.");
  if (file.size > 5 * 1024 * 1024)
    throw new Error("Cada imagen debe pesar como máximo 5 MB.");
  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () =>
      reject(new Error("No pudimos leer la imagen. Inténtalo de nuevo."));
    reader.readAsDataURL(file);
  });
  await new Promise<void>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve();
    image.onerror = () =>
      reject(new Error("El archivo no se pudo abrir como imagen."));
    image.src = source;
  });
  return source;
}
