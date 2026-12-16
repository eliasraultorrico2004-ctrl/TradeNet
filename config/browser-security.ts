/**
 * config/browser-security.ts
 * Política de seguridad del navegador. Valida variables públicas y construye CSP y cabeceras para Vite y el artefacto estático de producción.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
const turnstile = "https://challenges.cloudflare.com";

/** Permite exclusivamente las variables VITE públicas conocidas y rechaza secretos o claves no publicables. */
export function validatePublicEnvironment(env: Record<string, string>) {
  const allowed = new Set([
    "VITE_SUPABASE_URL",
    "VITE_SUPABASE_PUBLISHABLE_KEY",
    "VITE_TURNSTILE_SITE_KEY",
  ]);
  for (const [name, value] of Object.entries(env)) {
    if (name.startsWith("VITE_") && value && !allowed.has(name)) {
      throw new Error(
        `Variable pública no autorizada: ${name}. Revisa que no contenga un secreto.`,
      );
    }
  }
  if (
    env.VITE_SUPABASE_PUBLISHABLE_KEY &&
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.VITE_SUPABASE_PUBLISHABLE_KEY)
  ) {
    throw new Error(
      "La clave del frontend debe ser publicable; no se admiten secretos ni service_role.",
    );
  }
}

/** Genera CSP y cabeceras en función del origen autorizado y permite HMR solo en desarrollo. */
export function browserSecurityHeaders(supabaseUrl = "", development = false) {
  const api = supabaseUrl ? new URL(supabaseUrl) : null;
  if (
    api &&
    (api.username ||
      api.password ||
      api.pathname !== "/" ||
      api.search ||
      api.hash ||
      (api.protocol !== "https:" &&
        !(
          development &&
          api.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(api.hostname)
        )))
  ) {
    throw new Error(
      "La URL de Supabase no es válida para la política del navegador.",
    );
  }
  const connections = ["'self'", turnstile];
  if (api) {
    connections.push(api.origin);
    if (api.protocol === "https:")
      connections.push(api.origin.replace("https:", "wss:"));
  }
  if (development) connections.push("ws://127.0.0.1:*", "ws://localhost:*");
  const policy = [
    "default-src 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    `script-src 'self' ${turnstile}${development ? " 'unsafe-inline'" : ""}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    `img-src 'self' data: blob:${api ? ` ${api.origin}` : ""}`,
    "font-src 'self' https://fonts.gstatic.com",
    `connect-src ${connections.join(" ")}`,
    `frame-src ${turnstile}`,
    "frame-ancestors 'none'",
    "form-action 'self'",
    "manifest-src 'self'",
  ].join("; ");
  return {
    "Content-Security-Policy": policy,
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  };
}

// frame-ancestors only works as an HTTP header. Keep a fallback for static hosts.
/** Retira frame-ancestors de la política meta porque esa directiva debe llegar mediante cabecera HTTP. */
export function metaPolicy(policy: string) {
  return policy
    .split("; ")
    .filter((part) => !part.startsWith("frame-ancestors "))
    .join("; ");
}
