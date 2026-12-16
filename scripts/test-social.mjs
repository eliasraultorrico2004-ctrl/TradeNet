/**
 * scripts/test-social.mjs
 * Pruebas de favoritos y mensajería con el SDK real. Incluye paginación, concurrencia, aislamiento y reintentos de una respuesta perdida.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import {
  createSocialService,
  socialError,
} from "../src/lib/supabase/social.ts";
import { createSocialFixture } from "./helpers/social-fixture.mjs";
import { fixtureOrigin, fixtureKey } from "./helpers/auth-fixture.mjs";

/** Prepara dependencias y datos de prueba aislados; no utiliza cuentas ni tablas del proyecto remoto. */
function setup() {
  const fixture = createSocialFixture();
  /** Crea un cliente SDK independiente para probar usuarios con sesiones separadas sobre el mismo transporte local. */
  const actor = () => {
    const client = createClient(fixtureOrigin, fixtureKey, {
      global: { fetch: fixture.fetch },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    return { client, service: createSocialService(client) };
  };
  const ana = actor();
  const beto = actor();
  /** Inicia las sesiones sintéticas del escenario sin enviar credenciales a servicios externos. */
  const login = async () => {
    await ana.client.auth.signInWithPassword({
      email: "ana@example.test",
      password: "Prueba-12345",
    });
    await beto.client.auth.signInWithPassword({
      email: "beto@example.test",
      password: "Prueba-12345",
    });
  };
  const product = fixture.addProduct({ seller_id: fixture.secondUserId });
  fixture.addImage(product);
  return { fixture, ana, beto, product, login };
}
test("favoritos persistentes privados, sin duplicados y paginados conservan artículos retirados", async () => {
  const { fixture, ana, beto, product, login } = setup();
  await login();
  await ana.service.favorite(product.id, true);
  await ana.service.favorite(product.id, true);
  assert.equal(fixture.favorites.size, 1);
  assert.deepEqual(
    await ana.service.favoriteIds(fixture.firstUserId, [product.id]),
    [product.id],
  );
  assert.equal(
    (await beto.service.favorites(fixture.secondUserId, 1)).count,
    0,
  );
  product.hidden_at = new Date().toISOString();
  const unavailable = await ana.service.favorites(fixture.firstUserId, 1);
  assert.equal(unavailable.items[0].products, null);
  assert.equal(unavailable.items[0].product_id, product.id);
  for (let n = 0; n < 25; n++)
    await ana.service.favorite(fixture.addProduct().id, true);
  const first = await ana.service.favorites(fixture.firstUserId, 1);
  const second = await ana.service.favorites(fixture.firstUserId, 2);
  assert.equal(first.items.length, 20);
  assert.equal(second.items.length, 6);
  assert.equal(
    new Set([...first.items, ...second.items].map((f) => f.product_id)).size,
    26,
  );
  await ana.service.favorite(product.id, false);
  await ana.service.favorite(product.id, false);
  assert.equal(fixture.favorites.size, 25);
  assert.deepEqual(
    fixture.requests.find(
      (r) => r.method === "POST" && r.url.pathname.endsWith("favorites"),
    ).body,
    { product_id: product.id },
  );
});
test("conversación única, carreras recuperadas e identidad asignada por el servidor", async () => {
  const { fixture, ana, beto, product, login } = setup();
  await login();
  fixture.failure.conversationRace = true;
  const id = await ana.service.startConversation(product.id);
  assert.equal(await ana.service.startConversation(product.id), id);
  assert.equal(fixture.conversations.size, 1);
  assert.equal(
    (await beto.service.conversation(id)).buyer_id,
    fixture.firstUserId,
  );
  assert.deepEqual(
    fixture.requests.find(
      (r) => r.method === "POST" && r.url.pathname.endsWith("conversations"),
    ).body,
    { product_id: product.id },
  );
  product.status = "vendida";
  assert.equal(await ana.service.startConversation(product.id), id);
  await assert.rejects(beto.service.startConversation(product.id));
  assert.equal(await ana.service.conversation("invalid-id"), null);
});
test("historial mayor de 100 mensajes usa cursor estable y muestra solo el hilo solicitado", async () => {
  const { fixture, ana, product, login } = setup();
  await login();
  const c = fixture.addConversation(product);
  const other = fixture.addConversation(
    fixture.addProduct({ seller_id: fixture.secondUserId }),
  );
  fixture.addMessage(other, { body: "Otro hilo" });
  for (let i = 0; i < 123; i++)
    fixture.addMessage(c, {
      created_at: "2030-01-01T00:00:00.000Z",
      body: `Mensaje ${i}`,
    });
  const first = await ana.service.messages(c.id);
  assert.equal(first.items.length, 50);
  assert.equal(first.more, true);
  const second = await ana.service.messages(c.id, first.items[0]);
  const third = await ana.service.messages(c.id, second.items[0]);
  assert.equal(third.items.length, 23);
  assert.equal(third.more, false);
  const all = [...third.items, ...second.items, ...first.items];
  assert.equal(new Set(all.map((m) => m.id)).size, 123);
  const forward = await ana.service.messages(c.id, all[0], "newer");
  assert.deepEqual(
    forward.items.map((m) => m.id),
    all.slice(1, 51).map((m) => m.id),
  );
});
test("envíos con respuesta perdida y reintentos mantienen un solo mensaje", async () => {
  const { fixture, ana, product, login } = setup();
  await login();
  const c = fixture.addConversation(product);
  const nonce = crypto.randomUUID();
  fixture.failure.lostResponse = true;
  fixture.failure.recoverRead = true;
  await assert.rejects(ana.service.send(c.id, " Hola vendedor ", nonce));
  assert.equal(fixture.messages.size, 1);
  fixture.failure.recoverRead = false;
  const sent = await ana.service.send(c.id, " Hola vendedor ", nonce);
  assert.equal(sent.body, "Hola vendedor");
  assert.equal(fixture.messages.size, 1);
  assert.equal(
    (await ana.service.send(c.id, "Hola vendedor", nonce)).id,
    sent.id,
  );
  await assert.rejects(ana.service.send(c.id, "Texto distinto", nonce));
  const body = fixture.requests.find(
    (r) => r.method === "POST" && r.url.pathname.endsWith("messages"),
  ).body;
  assert.deepEqual(Object.keys(body).sort(), [
    "body",
    "client_nonce",
    "conversation_id",
  ]);
});
test("fallos de red y validación permiten reintentar; el historial sobrevive al retiro", async () => {
  const { fixture, ana, product, login } = setup();
  await login();
  const c = fixture.addConversation(product);
  for (const body of [" ", "x".repeat(2001)])
    await assert.rejects(ana.service.send(c.id, body, crypto.randomUUID()));
  fixture.failure.messageWrite = true;
  const nonce = crypto.randomUUID();
  await assert.rejects(ana.service.send(c.id, "Texto guardado", nonce));
  assert.equal(fixture.messages.size, 0);
  fixture.failure.messageWrite = false;
  product.deleted_at = new Date().toISOString();
  await ana.service.send(c.id, "Texto guardado", nonce);
  assert.equal((await ana.service.messages(c.id)).items.length, 1);
  fixture.failure.socialRead = true;
  await assert.rejects(ana.service.messages(c.id));
  assert.match(socialError({ code: "42501" }), /acceso/);
});
test("cuenta sin confirmar no guarda ni envía, y un tercero no lee hilos", async () => {
  const { fixture, ana, beto, product, login } = setup();
  await login();
  const own = fixture.addProduct({ seller_id: fixture.firstUserId });
  await assert.rejects(ana.service.startConversation(own.id));
  const c = fixture.addConversation(product);
  // Remove participation in the synthetic fixture to exercise the real SDK's empty response path.
  c.buyer_id = crypto.randomUUID();
  assert.equal(await ana.service.conversation(c.id), null);
  assert.equal((await ana.service.messages(c.id)).items.length, 0);
  fixture.users.get(fixture.secondUserId).email_confirmed_at = null;
  await assert.rejects(beto.service.favorite(product.id, true));
  await assert.rejects(
    beto.service.send(c.id, "Sin confirmar", crypto.randomUUID()),
  );
});
