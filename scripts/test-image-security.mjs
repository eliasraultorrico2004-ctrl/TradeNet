/**
 * scripts/test-image-security.mjs
 * Pruebas del decodificador real de imágenes y del handler inyectable. Verifica bytes, dimensiones, cuotas, identidad y limpieza frente a fallos.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  ImageMagick,
  initializeImageMagick,
  MagickFormat,
  MagickImageInfo,
  ResourceLimits,
} from "@imagemagick/magick-wasm";
import { processImage } from "../supabase/functions/process-image/processor.ts";
import { testImage } from "./helpers/test-image.mjs";
await initializeImageMagick(
  await readFile(
    new URL(import.meta.resolve("@imagemagick/magick-wasm/magick.wasm")),
  ),
);
test("procesamiento real produce WebP sin perfiles y reduce dimensiones", () => {
  const source = ImageMagick.read(testImage, (image) => {
    image.resize(2000, 1500);
    image.setProfile(
      "xmp",
      new TextEncoder().encode(
        '<x:xmpmeta xmlns:x="adobe:ns:meta/">GPS datos privados</x:xmpmeta>',
      ),
    );
    return image.write(MagickFormat.Png, (data) => new Uint8Array(data));
  });
  ImageMagick.read(source, (image) =>
    assert.ok(image.profileNames.includes("xmp")),
  );
  for (const [avatar, max] of [
    [false, 1600],
    [true, 512],
  ]) {
    const output = processImage(source, avatar);
    const info = MagickImageInfo.create(output);
    assert.equal(info.format, MagickFormat.WebP);
    assert.equal(info.width, max);
    assert.equal(info.height, max * 0.75);
    ImageMagick.read(output, (image) =>
      assert.equal(image.profileNames.length, 0),
    );
    assert.equal(
      new TextDecoder().decode(output).includes("GPS datos privados"),
      false,
    );
  }
});
test("rechaza una imagen real que supera el límite de dimensiones", () => {
  ResourceLimits.width = 10000n;
  const source = ImageMagick.read(testImage, (image) => {
    image.extent(9000, 1);
    return image.write(MagickFormat.Png, (data) => new Uint8Array(data));
  });
  assert.equal(MagickImageInfo.create(source).width, 9000);
  assert.throws(() => processImage(source, false));
});
test("rechaza contenido falso, truncado, vacío y tamaño excesivo antes de almacenarlo", () => {
  for (const bytes of [
    new Uint8Array(),
    new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    new Uint8Array([255, 216, 255, 0]),
    new Uint8Array(5242881),
  ]) {
    assert.throws(() => processImage(bytes, false));
  }
});
