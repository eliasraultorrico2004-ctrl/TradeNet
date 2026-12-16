/**
 * scripts/helpers/test-image.mjs
 * Generación de una imagen PNG sintética con compresión y CRC. Evita usar fotografías personales o descargar recursos para las pruebas de carga.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
// Small synthetic PNG for upload/UI tests; no external or personal photos.
import { deflateSync } from "node:zlib";
const width = 480,
  height = 360;
/** Calcula la suma CRC que exige cada bloque PNG de la imagen sintética. */
function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let i = 0; i < 8; i++)
      value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  }
  return (value ^ 0xffffffff) >>> 0;
}
/** Construye un bloque PNG con longitud, tipo, datos y CRC del contenido. */
function chunk(type, data) {
  const label = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([label, data])));
  return Buffer.concat([length, label, data, crc]);
}
const pixels = Buffer.alloc((width * 3 + 1) * height);
for (let y = 0; y < height; y++)
  for (let x = 0; x < width; x++) {
    const camera = x > 90 && x < 390 && y > 120 && y < 280;
    const top = x > 160 && x < 300 && y > 90 && y <= 120;
    const lens = (x - 240) ** 2 + (y - 200) ** 2 < 65 ** 2;
    const inner = (x - 240) ** 2 + (y - 200) ** 2 < 44 ** 2;
    const color = inner
      ? [156, 180, 155]
      : lens
        ? [209, 222, 191]
        : camera || top
          ? [41, 79, 65]
          : [233, 237, 224];
    const offset = y * (width * 3 + 1) + 1 + x * 3;
    pixels.set(color, offset);
  }
const header = Buffer.alloc(13);
header.writeUInt32BE(width, 0);
header.writeUInt32BE(height, 4);
header[8] = 8;
header[9] = 2;
export const testImage = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", header),
  chunk("IDAT", deflateSync(pixels)),
  chunk("IEND", Buffer.alloc(0)),
]);
