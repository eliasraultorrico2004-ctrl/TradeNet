/**
 * scripts/test-rate-limits.mjs
 * Pruebas del manejo de rate limits en el cliente y en el handler de imágenes. El control autoritativo se verifica por separado en PostgreSQL.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { createImageHandler } from "../supabase/functions/process-image/handler.ts";
import { rateLimitMessage } from "../src/lib/rate-limit.ts";
import { socialError } from "../src/lib/supabase/social.ts";
import { listingError } from "../src/lib/supabase/products.ts";
import {
  uploadProcessedImage,
  ImageUploadError,
} from "../src/lib/supabase/image-upload.ts";

const user = "72000000-0000-4000-8000-000000000001";
const origin = "http://127.0.0.1:5173";
/** Prepara dependencias y datos de prueba aislados; no utiliza cuentas ni tablas del proyecto remoto. */
function setup(admission = { data: 0, error: null }) {
  const calls = [];
  const admin = {
    auth: {
      /** Devuelve la identidad sintética del handler para probar decisiones del servidor sin un JWT real. */
      getUser: async () => ({
        data: { user: { id: user, email_confirmed_at: "2026-11-27" } },
        error: null,
      }),
    },
    /** Simula la respuesta de una función SQL para comprobar el manejo de cuotas y frecuencia en la prueba. */
    rpc: async (name, args) => {
      calls.push([name, args]);
      if (name === "consume_image_rate_limit") return admission;
      if (name === "reserve_image_upload")
        return { data: `${user}/prepared.webp`, error: null };
      return { data: null, error: null };
    },
    storage: {
      /** Proporciona el doble de consulta del SDK que necesita el escenario, sin acceso a tablas remotas. */
      from: () => ({
        /** Simula el resultado de almacenar una imagen en el escenario del handler; no carga archivos a Supabase. */
        upload: async () => {
          calls.push(["storage"]);
          return { error: null };
        },
      }),
    },
  };
  const handler = createImageHandler(admin, [origin], async (bytes) => {
    calls.push(["process"]);
    return bytes;
  });
  /** Construye la solicitud HTTP local que se entrega al handler inyectado durante la prueba. */
  function request(body = "invalid multipart") {
    return new Request(`${origin}/functions/v1/process-image`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-token", Origin: origin },
      body,
    });
  }
  return { calls, admin, handler, request };
}
test("429 is returned before reading the image or invoking processor/Storage", async () => {
  const { handler, request, calls } = setup({ data: 47, error: null });
  const req = request();
  const result = await handler(req);
  assert.equal(result.status, 429);
  assert.equal(req.bodyUsed, false);
  assert.equal(result.headers.get("Retry-After"), "47");
  assert.equal(
    result.headers.get("Access-Control-Expose-Headers"),
    "Retry-After",
  );
  assert.deepEqual(calls, [["consume_image_rate_limit", { p_user: user }]]);
  assert.equal((await result.json()).retryAfter, 47);
});
test("broken admission data or backend outage fails closed before image processing", async () => {
  for (const admission of [
    { data: null, error: null },
    { data: "0", error: null },
    { data: -1, error: null },
    { data: 3601, error: null },
    { data: null, error: { code: "PGRST202" } },
  ]) {
    const { handler, request, calls } = setup(admission);
    const req = request();
    assert.equal((await handler(req)).status, 503);
    assert.equal(req.bodyUsed, false);
    assert.equal(calls.length, 1);
  }
  const rejected = setup({ data: null, error: { code: "42501" } });
  assert.equal((await rejected.handler(rejected.request())).status, 403);
});
test("anonymous requests and preflights do not consume a user's image budget", async () => {
  const { handler, calls } = setup();
  assert.equal(
    (
      await handler(
        new Request(origin, { method: "OPTIONS", headers: { Origin: origin } }),
      )
    ).status,
    204,
  );
  assert.equal(
    (await handler(new Request(origin, { method: "POST", body: "x" }))).status,
    401,
  );
  assert.equal(calls.length, 0);
});
test("an admitted request still validates the file and uploads only after quota reservation", async () => {
  const { handler, request, calls } = setup();
  const invalid = await handler(request());
  assert.equal(invalid.status, 400); // malformed multipart is rejected; no processor call
  assert.deepEqual(
    calls.map(([name]) => name),
    ["consume_image_rate_limit"],
  );
  calls.length = 0;
  const form = new FormData();
  form.append("bucket", "avatars");
  form.append("user_id", "an-untrusted-user-id");
  form.append(
    "file",
    new File([new Uint8Array([1, 2, 3])], "avatar.webp", {
      type: "image/webp",
    }),
  );
  const response = await handler(request(form));
  assert.equal(response.status, 200);
  assert.deepEqual(
    calls.map(([name]) => name),
    ["consume_image_rate_limit", "process", "reserve_image_upload", "storage"],
  );
  assert.equal(calls[0][1].p_user, user);
  assert.equal(calls[2][1].p_user, user);
});
test("database throttles produce useful Spanish messages instead of connection errors", () => {
  const error = {
    code: "PT429",
    details: JSON.stringify({ action: "message", retryAfter: 61 }),
  };
  assert.match(socialError(error), /2 minutos/);
  assert.match(listingError(error), /2 minutos/);
  assert.match(
    rateLimitMessage({ code: "rate_limited", retryAfter: 9 }),
    /9 segundos/,
  );
  assert.match(
    rateLimitMessage({ code: "PT429", details: "invalid JSON" }),
    /Espera/,
  );
  assert.equal(rateLimitMessage({ code: "42501" }), null);
});
test("SDK image errors preserve cooldown guidance for avatars and product photos", async () => {
  const client = createClient(
    "http://127.0.0.1:54322",
    "sb_publishable_fixture",
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        /** Enruta la petición del SDK a los endpoints sintéticos del fixture y aplica sus fallos de prueba. */
        fetch: async () =>
          new Response(
            JSON.stringify({
              code: "rate_limited",
              retryAfter: 30,
              error: "limited",
            }),
            {
              status: 429,
              headers: {
                "Content-Type": "application/json",
                "Retry-After": "30",
              },
            },
          ),
      },
    },
  );
  await assert.rejects(
    uploadProcessedImage(
      client,
      "avatars",
      new File(["sample"], "x.webp", { type: "image/webp" }),
    ),
    (error) =>
      error instanceof ImageUploadError && /30 segundos/.test(error.message),
  );
});
