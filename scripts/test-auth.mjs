/**
 * scripts/test-auth.mjs
 * Pruebas de Auth y perfiles con el SDK real y transporte HTTP simulado. Incluye carreras de sesión, recuperación y limpieza de avatares.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { createAccountService } from "../src/lib/supabase/accounts.ts";
import { createProfileService } from "../src/lib/supabase/profiles.ts";
import { observeSession } from "../src/lib/supabase/session.ts";
import {
  authRedirect,
  authErrorMessage,
  callbackErrorFromUrl,
  safeDestination,
} from "../src/lib/supabase/auth-helpers.ts";
import {
  createAuthFixture,
  fixtureOrigin,
  fixtureKey,
  firstUserId,
  secondUserId,
} from "./helpers/auth-fixture.mjs";

/** Prepara dependencias y datos de prueba aislados; no utiliza cuentas ni tablas del proyecto remoto. */
function setup(storage) {
  const fixture = createAuthFixture();
  const client = createClient(fixtureOrigin, fixtureKey, {
    global: { fetch: fixture.fetch },
    auth: {
      persistSession: !!storage,
      storage,
      storageKey: "tradenet-test-session",
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return {
    fixture,
    client,
    accounts: createAccountService(client),
    profiles: createProfileService(client),
  };
}

test("los destinos de correo y de ingreso rechazan redirecciones externas y parámetros sensibles", () => {
  for (const input of [
    "https://evil.test",
    "//evil.test",
    "/\\evil.test",
    "/mensajes/../ingresar",
    "/mi-perfil?access_token=secreto",
    "/admin/reportes",
    "/%2f%2fevil.test",
    null,
  ])
    assert.equal(safeDestination(input), "/mi-perfil");
  assert.equal(
    safeDestination("/productos/prueba/editar"),
    "/productos/prueba/editar",
  );
  const confirmation = new URL(
    authRedirect("http://127.0.0.1:5173", false, "/favoritos"),
  );
  assert.equal(confirmation.pathname, "/confirmar-correo");
  assert.equal(confirmation.searchParams.get("continuar"), "/favoritos");
  assert.equal(
    authRedirect("http://127.0.0.1:5173", true),
    "http://127.0.0.1:5173/actualizar-contrasena",
  );
  assert.match(
    callbackErrorFromUrl(
      "https://tradenet.test/#error=access_denied&error_description=SECRET",
    ),
    /enlace/,
  );
  assert.doesNotMatch(
    callbackErrorFromUrl(
      "https://tradenet.test/?error_code=otp_expired&error_description=SECRET",
    ),
    /SECRET/,
  );
  assert.equal(callbackErrorFromUrl("https://tradenet.test/"), null);
  assert.match(authErrorMessage({ code: "email_not_confirmed" }), /Confirma/);
  assert.doesNotMatch(
    authErrorMessage({ message: "private DB detail" }),
    /private/,
  );
});

test("registro y correos usan el SDK real, metadatos públicos mínimos y URLs del sitio", async () => {
  const { fixture, accounts } = setup();
  const result = await accounts.register(
    " nueva@example.test ",
    "Clave-12345",
    "  Ana Nueva  ",
    "http://localhost:5173",
    "/mensajes",
  );
  assert.equal(result.session, null);
  const signup = fixture.requests.find((item) =>
    item.url.pathname.endsWith("signup"),
  );
  assert.deepEqual(signup.body.data, { display_name: "Ana Nueva" });
  assert.equal(signup.body.email, "nueva@example.test");
  assert.equal(
    new URL(signup.url.searchParams.get("redirect_to")).searchParams.get(
      "continuar",
    ),
    "/mensajes",
  );
  await accounts.recover(" ana@example.test ", "http://localhost:5173");
  assert.equal(
    fixture.requests.at(-1).url.searchParams.get("redirect_to"),
    "http://localhost:5173/actualizar-contrasena",
  );
  await accounts.resendConfirmation(
    "ana@example.test",
    "http://localhost:5173",
    "/favoritos",
  );
  assert.equal(fixture.requests.at(-1).body.type, "signup");
  await assert.rejects(
    accounts.register(
      "x@example.test",
      "password",
      "  ",
      "http://localhost:5173",
      "/mi-perfil",
    ),
    /nombre/,
  );
});

test("credenciales, restauración, renovación, actualización de contraseña y cierre de sesión", async () => {
  const saved = new Map();
  const storage = {
    /** Lee el almacenamiento simulado del SDK para comprobar restauración de sesiones sin localStorage real. */
    getItem: (key) => saved.get(key) ?? null,
    /** Guarda un valor de sesión exclusivamente en el almacenamiento en memoria de la prueba. */
    setItem: (key, value) => saved.set(key, value),
    /** Retira una clave del almacenamiento simulado al probar la salida de la cuenta. */
    removeItem: (key) => saved.delete(key),
  };
  const { fixture, client, accounts } = setup(storage);
  await assert.rejects(
    accounts.login("ana@example.test", "incorrecta"),
    (error) => error.code === "invalid_credentials",
  );
  await accounts.login("ana@example.test", "Prueba-12345");
  assert.equal(
    (await client.auth.getSession()).data.session.user.id,
    firstUserId,
  );
  assert.ok(saved.has("tradenet-test-session"));
  const restored = createClient(fixtureOrigin, fixtureKey, {
    global: { fetch: fixture.fetch },
    auth: {
      storage,
      storageKey: "tradenet-test-session",
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  assert.equal(
    (await restored.auth.getSession()).data.session.user.id,
    firstUserId,
  );
  assert.equal(
    (await client.auth.refreshSession()).data.session.user.id,
    firstUserId,
  );
  await accounts.updatePassword("Nueva-Clave-12345");
  assert.equal(
    fixture.requests.find(
      (item) => item.url.pathname === "/auth/v1/user" && item.method === "PUT",
    ).body.password,
    "Nueva-Clave-12345",
  );
  await accounts.signOut();
  assert.equal((await client.auth.getSession()).data.session, null);
  assert.equal(saved.has("tradenet-test-session"), false);
  assert.equal(
    fixture.requests
      .find((item) => item.url.pathname.endsWith("logout"))
      .url.searchParams.get("scope"),
    "local",
  );
});

test("las sesiones tardías no sobrescriben un cierre; recuperación y desmontaje se respetan", async () => {
  let listener;
  let finish;
  let unsubscribed = false;
  const fakeClient = {
    auth: {
      /** Registra un observador de eventos de sesión en el doble de prueba del SDK. */
      onAuthStateChange(callback) {
        listener = callback;
        return {
          data: {
            subscription: {
              /** Retira el observador simulado para verificar que el desmontaje no conserva suscripciones. */
              unsubscribe() {
                unsubscribed = true;
              },
            },
          },
        };
      },
      /** Resuelve la sesión inicial simulada y permite comprobar respuestas tardías frente a eventos de Auth. */
      getSession() {
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    },
  };
  const states = [];
  const stop = observeSession(fakeClient, (state) => states.push(state));
  const session = createAuthFixture().session();
  listener("PASSWORD_RECOVERY", session);
  assert.equal(states.at(-1).recovery, true);
  listener("SIGNED_OUT", null);
  finish({ data: { session }, error: null });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(states.at(-1).session, null);
  assert.equal(states.at(-1).recovery, false);
  stop();
  listener("SIGNED_IN", session);
  assert.equal(states.length, 2);
  assert.equal(unsubscribed, true);
});

test("fallo inicial de conexión deja un estado recuperable sin inventar una sesión", async () => {
  const states = [];
  const stop = observeSession(
    {
      auth: {
        /** Registra un observador de eventos de sesión en el doble de prueba del SDK. */
        onAuthStateChange: () => ({
          data: {
            subscription: {
              /** Retira el observador simulado para verificar que el desmontaje no conserva suscripciones. */
              unsubscribe() {},
            },
          },
        }),
        /** Resuelve la sesión inicial simulada y permite comprobar respuestas tardías frente a eventos de Auth. */
        getSession: async () => {
          throw new TypeError("offline");
        },
      },
    },
    (state) => states.push(state),
  );
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(states.at(-1).status, "error");
  assert.equal(states.at(-1).session, null);
  stop();
});

test("perfil: nombre y avatar persisten; reemplazo y eliminación limpian el archivo anterior", async () => {
  const { fixture, accounts, profiles } = setup();
  await accounts.login("ana@example.test", "Prueba-12345");
  assert.equal((await profiles.load(firstUserId)).display_name, "Ana Prueba");
  assert.equal(await profiles.load("id-invalido"), null);
  const image = new File([new Uint8Array([1, 2, 3])], "avatar.png", {
    type: "image/png",
  });
  const first = await profiles.save(" Ana Editada ", image);
  const firstPath = first.profile.avatar_path;
  assert.ok(firstPath.startsWith(`${firstUserId}/`));
  assert.equal(first.profile.display_name, "Ana Editada");
  assert.ok(fixture.files.has(firstPath));
  assert.match(await profiles.avatarUrl(firstPath), /token=fixture/);
  const second = await profiles.save("Ana Segunda", image);
  assert.notEqual(second.profile.avatar_path, firstPath);
  assert.equal(fixture.files.has(firstPath), false);
  const removed = await profiles.save("Ana Segunda", null);
  assert.equal(removed.profile.avatar_path, null);
  assert.equal(fixture.files.size, 0);
  const publicRow = await profiles.load(firstUserId);
  assert.equal("email" in publicRow, false);
  assert.equal("role" in publicRow, false);
});

test("fallos de avatar y perfil conservan el registro anterior y limpian subidas incompletas", async () => {
  const { fixture, accounts, profiles } = setup();
  await accounts.login("ana@example.test", "Prueba-12345");
  const image = new File(["content"], "avatar.webp", { type: "image/webp" });
  await assert.rejects(
    profiles.save("Ana", new File(["x"], "x.svg", { type: "image/svg+xml" })),
    /imagen/,
  );
  await assert.rejects(
    profiles.save("Ana", new File([], "x.png", { type: "image/png" })),
    /imagen/,
  );
  await assert.rejects(
    profiles.save(
      "Ana",
      new File([new Uint8Array(5242881)], "big.png", { type: "image/png" }),
    ),
    /imagen/,
  );
  fixture.failure.upload = true;
  await assert.rejects(profiles.save("Ana", image));
  assert.equal(fixture.files.size, 0);
  fixture.failure.upload = false;
  fixture.failure.profileWrite = true;
  await assert.rejects(profiles.save("Ana", image));
  assert.equal(fixture.files.size, 0);
  assert.equal(fixture.profiles.get(firstUserId).display_name, "Ana Prueba");
  fixture.failure.profileWrite = false;
  const first = await profiles.save("Ana", image);
  fixture.failure.cleanup = true;
  const replacement = await profiles.save("Ana", image);
  assert.equal(replacement.cleanupPending, true);
  assert.notEqual(replacement.profile.avatar_path, first.profile.avatar_path);
});

test("el servicio usa la identidad autenticada actual y rechaza modificaciones sin confirmación", async () => {
  const { fixture, client, accounts, profiles } = setup();
  await assert.rejects(profiles.save("Ana", undefined));
  await accounts.login("beto@example.test", "Prueba-12345");
  const saved = await profiles.save("Beto Editado", undefined);
  assert.equal(saved.profile.id, secondUserId);
  assert.equal(fixture.profiles.get(firstUserId).display_name, "Ana Prueba");
  const forbidden = await client
    .from("profiles")
    .update({ display_name: "Intruso" })
    .eq("id", firstUserId)
    .select()
    .single();
  assert.equal(forbidden.error.code, "42501");
  fixture.users.get(secondUserId).email_confirmed_at = null;
  await assert.rejects(profiles.save("Beto", undefined), /Confirma/);
});
