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
import { testImage } from "./helpers/test-image.mjs";

const productMode = process.argv.includes("--products");
const fixture = productMode ? createProductFixture() : createAuthFixture();
if (productMode) {
  fixture.addImage(
    fixture.addProduct({
      title: "Bicicleta urbana de prueba",
      description:
        "Bicicleta urbana cuidada, frenos revisados y asiento regulable.",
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
const api = createHttpServer(async (request, response) => {
  response.setHeader("Access-Control-Allow-Origin", "http://127.0.0.1:5174");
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
    const result = await fixture.fetch(`${fixtureOrigin}${request.url}`, {
      method: request.method,
      headers: request.headers,
      body: raw.length ? raw.toString() : undefined,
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
const vite = await createViteServer({
  cacheDir: ".npm-cache/vite-auth-fixture",
  server: { host: "127.0.0.1", port: 5174, strictPort: true },
});
await vite.listen();
console.log(
  "Prueba local aislada: http://127.0.0.1:5174 — ana@example.test / Prueba-12345. No se envían correos ni se modifica Supabase.",
);
async function stop() {
  await vite.close();
  api.closeAllConnections();
  await new Promise((resolve) => api.close(resolve));
  process.exit(0);
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
