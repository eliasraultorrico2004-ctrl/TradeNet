/**
 * src/lib/rate-limit.ts
 * Traducción de respuestas de límite de frecuencia a mensajes para la interfaz. No decide ni consume los límites; esa parte pertenece al servidor.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
/** Reconoce la respuesta de límite y construye un aviso con el tiempo de espera disponible. */
export function rateLimitMessage(error: unknown): string | null {
  if (
    !error ||
    typeof error !== "object" ||
    !("code" in error) ||
    !["PT429", "rate_limited"].includes(String(error.code))
  )
    return null;
  let seconds = "retryAfter" in error ? Number(error.retryAfter) : 0;
  if ("details" in error && typeof error.details === "string") {
    try {
      seconds = Number(JSON.parse(error.details).retryAfter);
    } catch {
      /* fallback */
    }
  }
  if (!Number.isFinite(seconds) || seconds < 1 || seconds > 3600) {
    return "Alcanzaste el límite temporal. Espera antes de volver a intentar.";
  }
  const minutes = Math.ceil(seconds / 60);
  const delay =
    seconds < 60
      ? `${Math.ceil(seconds)} segundos`
      : `${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
  return `Alcanzaste el límite temporal. Vuelve a intentar en ${delay}.`;
}
