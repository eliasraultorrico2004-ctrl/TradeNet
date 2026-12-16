/**
 * scripts/check-security.mjs
 * Comprobación remota de seguridad mediante lectura de configuración y API. El informe omite claves y no crea usuarios o publicaciones de prueba.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { readFile, writeFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { readSupabaseConfiguration } from "../src/lib/supabase/configuration.ts";

const local = parseEnv(
  await readFile(new URL("../.env.local", import.meta.url), "utf8"),
);
const configuration = readSupabaseConfiguration({ ...local, ...process.env });
if (configuration.status !== "ready") throw new Error(configuration.message);
const client = createClient(configuration.url, configuration.publishableKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});
const uuid = "00000000-0000-4000-8000-000000000000";
const checks = [
  [
    "imageRateAdmission",
    () => client.rpc("consume_image_rate_limit", { p_user: uuid }),
  ],
  ["blocks", () => client.from("user_blocks").select("blocked_id")],
  ["reports", () => client.from("safety_reports").select("id")],
  ["adminOverview", () => client.rpc("safety_admin_overview")],
  [
    "reportSubmission",
    () =>
      client.rpc("submit_safety_report", {
        p_type: "message",
        p_target: uuid,
        p_reason: "other",
        p_detail: "",
      }),
  ],
  [
    "accountRestriction",
    () =>
      client.rpc("restrict_account", {
        p_user: uuid,
        p_suspend: true,
        p_reason: "Unauthorized request",
      }),
  ],
  [
    "uploadReservation",
    () =>
      client.rpc("reserve_image_upload", {
        p_user: uuid,
        p_bucket: "avatars",
        p_product: null,
        p_bytes: 1,
      }),
  ],
];
const report = {
  checkedAt: new Date().toISOString(),
  anonymous: {},
  captcha: local.VITE_TURNSTILE_SITE_KEY
    ? "site-key-configured; verify-provider-in-dashboard"
    : "pending-turnstile-widget",
  credentialsPrinted: false,
};
for (const [name, run] of checks) {
  const result = await run();
  if (result.error?.code !== "42501") {
    throw new Error(`${name}: expected permission denied`);
  }
  report.anonymous[name] = "denied";
}
const response = await fetch(
  `${configuration.url}/functions/v1/process-image`,
  {
    method: "OPTIONS",
    headers: { Origin: "http://127.0.0.1:5173" },
    signal: AbortSignal.timeout(15000),
  },
);
if (response.status !== 204) {
  throw new Error("La función de imágenes no inicia correctamente");
}
const unauthorized = await fetch(
  `${configuration.url}/functions/v1/process-image`,
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(15000),
  },
);
if (unauthorized.status !== 401) {
  throw new Error("La función debe exigir autenticación");
}
report.imageFunction = { startup: "ok", anonymousUpload: "denied" };
if (process.argv.includes("--report")) {
  await writeFile(
    new URL("../docs/fase-8-seguridad-verificacion.json", import.meta.url),
    JSON.stringify(report, null, 2) + "\n",
  );
}
console.log(JSON.stringify(report, null, 2));
