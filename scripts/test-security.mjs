/**
 * scripts/test-security.mjs
 * Pruebas del contrato de bloqueos, reportes y moderación con transporte local. Complementa las comprobaciones de permisos SQL.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { createAccountService } from "../src/lib/supabase/accounts.ts";
import { createSafetyService } from "../src/lib/supabase/safety.ts";
import { createSafetyFixture } from "./helpers/safety-fixture.mjs";
import {
  createAuthFixture,
  fixtureKey,
  fixtureOrigin,
} from "./helpers/auth-fixture.mjs";
/** Prepara dependencias y datos de prueba aislados; no utiliza cuentas ni tablas del proyecto remoto. */
function setup() {
  const fixture = createSafetyFixture();
  const client = createClient(fixtureOrigin, fixtureKey, {
    global: { fetch: fixture.fetch },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return {
    fixture,
    client,
    accounts: createAccountService(client),
    safety: createSafetyService(client),
  };
}
test("tokens CAPTCHA llegan al proveedor en registro, ingreso, recuperación y reenvío", async () => {
  const fixture = createAuthFixture();
  const client = createClient(fixtureOrigin, fixtureKey, {
    global: { fetch: fixture.fetch },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const accounts = createAccountService(client);
  await accounts.register(
    "nueva@example.test",
    "Clave-12345",
    "Ana",
    "http://localhost:5173",
    "/mi-perfil",
    "registro-token",
  );
  await accounts.login("ana@example.test", "Prueba-12345", "ingreso-token");
  await accounts.recover(
    "ana@example.test",
    "http://localhost:5173",
    "recuperar-token",
  );
  await accounts.resendConfirmation(
    "ana@example.test",
    "http://localhost:5173",
    "/mi-perfil",
    "reenviar-token",
  );
  for (const [endpoint, token] of [
    ["signup", "registro-token"],
    ["token", "ingreso-token"],
    ["recover", "recuperar-token"],
    ["resend", "reenviar-token"],
  ]) {
    const request = fixture.requests.find(
      (r) => r.url.pathname === `/auth/v1/${endpoint}`,
    );
    assert.equal(request.body.gotrue_meta_security.captcha_token, token);
  }
});
test("servicio de seguridad integra denuncia, bloqueo, revisión y restauración", async () => {
  const { fixture, accounts, safety } = setup();
  await accounts.login("beto@example.test", "Prueba-12345");
  const product = fixture.addProduct({ seller_id: fixture.firstUserId });
  await safety.block(fixture.firstUserId, true);
  assert.equal(await safety.blocked(fixture.firstUserId), true);
  assert.equal(await safety.contact(fixture.firstUserId), false);
  await safety.block(fixture.firstUserId, false);
  const id = await safety.report("product", product.id, "fraud", "Revisar");
  await assert.rejects(safety.resolve(id, "hidden", "Intento ajeno"));
  await accounts.signOut();
  await accounts.login("ana@example.test", "Prueba-12345");
  assert.equal((await safety.status()).admin, true);
  assert.equal((await safety.reports(1, "pending")).count, 1);
  await safety.resolve(id, "hidden", "Revisión de prueba");
  assert.ok(fixture.products.get(product.id).hidden_at);
  await safety.restore(product.id, "Corregida");
  assert.equal(fixture.products.get(product.id).hidden_at, null);
  await safety.restrict(fixture.secondUserId, true, "Prueba de suspensión");
  assert.equal((await safety.overview()).accounts.length, 1);
  await safety.restrict(fixture.secondUserId, false, "Revisión favorable");
  assert.equal((await safety.overview()).accounts.length, 0);
});
