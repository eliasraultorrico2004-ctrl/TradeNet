/**
 * supabase/functions/process-image/processor.ts
 * Reprocesamiento de imágenes con ImageMagick WASM. Verifica firma y dimensiones, limita recursos, orienta, redimensiona y elimina metadatos antes de WebP.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import {
  ImageMagick,
  MagickFormat,
  MagickImageInfo,
  MagickReadSettings,
  ResourceLimits,
} from "@imagemagick/magick-wasm";

/** Verifica firma, tamaño y dimensiones, limita memoria/tiempo y devuelve WebP orientado y sin metadatos. */
export function processImage(input: Uint8Array, avatar: boolean): Uint8Array {
  if (!input.length || input.length > 5242880) {
    throw new Error("Usa imágenes de hasta 5 MB.");
  }
  /** Lee la parte necesaria de la firma binaria para distinguir PNG y WebP sin confiar en la extensión. */
  const ascii = (a: number, b: number) =>
    new TextDecoder().decode(input.slice(a, b));
  const format = input[0] === 255 && input[1] === 216 && input[2] === 255
    ? MagickFormat.Jpeg
    : input[0] === 137 && ascii(1, 4) === "PNG" && input[4] === 13 &&
        input[5] === 10 && input[6] === 26 && input[7] === 10
    ? MagickFormat.Png
    : ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP"
    ? MagickFormat.WebP
    : undefined;
  if (!format) {
    throw new Error("El contenido debe ser una imagen JPEG, PNG o WebP.");
  }
  ResourceLimits.width = 8000n;
  ResourceLimits.height = 8000n;
  ResourceLimits.area = 20000000n;
  ResourceLimits.memory = 134217728n;
  ResourceLimits.disk = 0n;
  ResourceLimits.listLength = 8n;
  ResourceLimits.maxProfileSize = 1048576n;
  ResourceLimits.time = 8n;
  const settings = new MagickReadSettings({
    format,
    frameIndex: 0,
    frameCount: 1,
  });
  const info = MagickImageInfo.create(input, settings);
  if (
    info.width < 1 || info.height < 1 || info.width > 8000 ||
    info.height > 8000 || info.width * info.height > 20000000
  ) {
    throw new Error(
      "La foto no puede superar 8.000 píxeles por lado ni 20 megapíxeles.",
    );
  }
  return ImageMagick.read(input, settings, (image) => {
    image.autoOrient();
    const max = avatar ? 512 : 1600;
    if (image.width > max || image.height > max) {
      const scale = max / Math.max(image.width, image.height);
      image.resize(
        Math.max(1, Math.round(image.width * scale)),
        Math.max(1, Math.round(image.height * scale)),
      );
    }
    image.strip();
    image.quality = 82;
    return image.write(MagickFormat.WebP, (data) => {
      if (!data.length || data.length > 5242880) {
        throw new Error("No se pudo preparar la foto dentro del límite.");
      }
      return new Uint8Array(data);
    });
  });
}
