/**
 * src/lib/safe-links.ts
 * Análisis de texto y clasificación de enlaces. Solo reconoce protocolos admitidos, separa destinos externos y conserva contenido no seguro como texto.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
export type TextPart = {
  text: string;
  href?: string;
  host?: string;
  external?: boolean;
  insecure?: boolean;
};

/** Conserva texto e identifica enlaces de protocolos permitidos, distinguiendo rutas internas y sitios externos. */
export function safeLinkParts(text: string, origin: string): TextPart[] {
  const parts: TextPart[] = [];
  const pattern = /(?:https?:\/\/|www\.)[^\s<>"'`]+/giu;
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index!;
    let candidate = match[0].replace(/[.,;:!?]+$/u, "");
    // Leave prose punctuation outside the URL, preserving balanced path brackets.
    for (const [open, close] of [
      ["(", ")"],
      ["[", "]"],
      ["{", "}"],
    ]) {
      while (
        candidate.endsWith(close) &&
        candidate.split(close).length > candidate.split(open).length
      ) {
        candidate = candidate.slice(0, -1);
      }
    }
    if (start > cursor) parts.push({ text: text.slice(cursor, start) });
    let part: TextPart = { text: candidate };
    try {
      const url = new URL(
        /^www\./iu.test(candidate) ? `https://${candidate}` : candidate,
      );
      if (
        ["https:", "http:"].includes(url.protocol) &&
        !url.username &&
        !url.password &&
        !/[\u0000-\u0020\u007f-\u009f\u202a-\u202e\u2066-\u2069\\]/u.test(
          candidate,
        )
      ) {
        part = {
          text: candidate,
          href: url.href,
          host: url.host,
          external: url.origin !== new URL(origin).origin,
          insecure: url.protocol === "http:",
        };
      }
    } catch {
      /* Invalid URLs remain ordinary escaped text. */
    }
    parts.push(part);
    cursor = start + candidate.length;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) });
  return parts;
}
