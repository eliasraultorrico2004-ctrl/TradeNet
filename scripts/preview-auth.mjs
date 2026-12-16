/**
 * scripts/preview-auth.mjs
 * Servidor exclusivo de QA local con API simulada y Vite. Dos puertos separan las sesiones de cuentas sintéticas; no conecta con el Supabase remoto.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
// A separate localhost preview for UI QA. All accounts and emails are synthetic.
// The normal dev/build commands never load this fixture or override .env.local.
import { createServer as createHttpServer } from "node:http";
import { createServer as createViteServer } from "vite";
import {
  createAuthFixture,
  fixtureKey,
  fixtureOrigin,
} from "./helpers/auth-fixture.mjs";
import { createProductFixture } from "./helpers/product-fixture.mjs";
import { createSocialFixture } from "./helpers/social-fixture.mjs";
import { testImage } from "./helpers/test-image.mjs";
import { createSafetyFixture } from "./helpers/safety-fixture.mjs";

const rateMode = process.argv.includes("--rate-limits");
const securityMode = rateMode || process.argv.includes("--security");
const socialMode = securityMode || process.argv.includes("--social");
const productMode = socialMode || process.argv.includes("--products");
const fixture = securityMode
  ? createSafetyFixture()
  : socialMode
    ? createSocialFixture()
    : productMode
      ? createProductFixture()
      : createAuthFixture();
if (productMode) {
  fixture.addImage(
    fixture.addProduct({
      title: "Bicicleta urbana de prueba",
      description:
        "Bicicleta urbana cuidada, frenos revisados y asiento regulable." +
        (securityMode
          ? " Consulta el enlace de prueba https://example.org/detalles. No envíes contraseñas ni códigos."
          : ""),
      category_id: "deportes",
      city_id: "cochabamba",
      seller_id: fixture.secondUserId,
      price: 1250,
    }),
  );
  fixture.addImage(
    fixture.addProduct({ title: "Cámara de prueba con estuche", price: 450 }),
  );
}
if (socialMode) {
  const camera = [...fixture.products.values()].find(
    (p) => p.seller_id === fixture.firstUserId,
  );
  const history = fixture.addConversation(camera, fixture.secondUserId);
  for (let i = 0; i < 65; i++)
    fixture.addMessage(history, {
      body: `Mensaje del historial ${i + 1}`,
      sender_id: i % 2 ? fixture.firstUserId : fixture.secondUserId,
    });
  if (securityMode)
    fixture.addMessage(history, {
      sender_id: fixture.secondUserId,
      body: "Enlace externo de prueba: https://example.org/consulta. Texto que debe permanecer inerte: <img src=x onerror=alert(1)> javascript:alert(1)",
    });
  const retired = fixture.addProduct({
    title: "Artículo retirado de prueba",
    seller_id: fixture.secondUserId,
    hidden_at: new Date().toISOString(),
  });
  fixture.favorites.set(`${fixture.firstUserId}:${retired.id}`, {
    user_id: fixture.firstUserId,
    product_id: retired.id,
    created_at: new Date().toISOString(),
  });
}
const api = createHttpServer(async (request, response) => {
  const origins = ["http://127.0.0.1:5174", "http://127.0.0.1:5175"];
  if (origins.includes(request.headers.origin))
    response.setHeader("Access-Control-Allow-Origin", request.headers.origin);
  response.setHeader("Access-Control-Expose-Headers", "content-range");
  response.setHeader(
    "Access-Control-Allow-Headers",
    request.headers["access-control-request-headers"] ?? "content-type",
  );
  response.setHeader(
    "Access-Control-Allow-Methods",
    "GET,POST,PUT,PATCH,DELETE,OPTIONS",
  );
  if (request.method === "OPTIONS") {
    response.writeHead(204).end();
    return;
  }
  // Explicit QA mode: show server 429 states without touching real accounts.
  if (
    rateMode &&
    request.method === "POST" &&
    [
      "/rest/v1/messages",
      "/rest/v1/products",
      "/rest/v1/rpc/submit_safety_report",
      "/functions/v1/process-image",
    ].includes(request.url.split("?")[0])
  ) {
    response.writeHead(429, {
      "Content-Type": "application/json",
      "Retry-After": "60",
    });
    response.end(
      JSON.stringify({
        code: "PT429",
        message: "rate_limited",
        details: JSON.stringify({ retryAfter: 60 }),
      }),
    );
    return;
  }
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const raw = Buffer.concat(chunks);
  try {
    if (
      (request.url.startsWith("/storage/v1/object/sign/avatars/") ||
        request.url.startsWith("/storage/v1/object/sign/product-images/")) &&
      request.method === "GET"
    ) {
      response.setHeader("Content-Type", "image/png");
      response.end(testImage);
      return;
    }
    const body = request.headers["content-type"]?.startsWith(
      "multipart/form-data",
    )
      ? await new Response(raw, {
          headers: { "content-type": request.headers["content-type"] },
        }).formData()
      : raw.length
        ? raw.toString()
        : undefined;
    const result = await fixture.fetch(`${fixtureOrigin}${request.url}`, {
      method: request.method,
      headers: request.headers,
      body,
    });
    response.statusCode = result.status;
    response.setHeader("Content-Type", "application/json");
    response.setHeader("X-Supabase-Api-Version", "2024-01-01");
    if (result.headers.has("content-range"))
      response.setHeader("Content-Range", result.headers.get("content-range"));
    response.end(await result.text());
  } catch {
    response.writeHead(500).end('{"message":"local fixture failed"}');
  }
});
await new Promise((resolve) => api.listen(54322, "127.0.0.1", resolve));
process.env.VITE_SUPABASE_URL = fixtureOrigin;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = fixtureKey;
process.env.VITE_TURNSTILE_SITE_KEY = "";
const vite = await createViteServer({
  cacheDir: ".npm-cache/vite-auth-fixture",
  server: { host: "127.0.0.1", port: 5174, strictPort: true },
});
await vite.listen();
const peer = socialMode
  ? await createViteServer({
      cacheDir: ".npm-cache/vite-social-peer",
      server: { host: "127.0.0.1", port: 5175, strictPort: true },
    })
  : null;
if (peer) await peer.listen();
console.log(
  "Prueba local aislada: http://127.0.0.1:5174 — ana@example.test / Prueba-12345. No se envían correos ni se modifica Supabase.",
);
if (peer)
  console.log(
    "Segunda cuenta aislada: http://127.0.0.1:5175 — beto@example.test / Prueba-12345. Ambas ventanas comparten solo los datos sintéticos de este proceso.",
  );
/** Cierra los servidores Vite y la API sintética que abrió este proceso de pruebas. */
async function stop() {
  if (peer) await peer.close();
  await vite.close();
  api.closeAllConnections();
  await new Promise((resolve) => api.close(resolve));
  process.exit(0);
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
