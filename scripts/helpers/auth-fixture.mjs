/**
 * scripts/helpers/auth-fixture.mjs
 * Contrato HTTP simulado de Auth, perfiles y avatares. Usa identidades sintéticas y tokens locales que no tienen validez en Supabase.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
// Isolated HTTP-contract fixture. Never imported by src/ or connected to remote Supabase.
export const fixtureOrigin = "http://127.0.0.1:54322";
export const fixtureKey = "sb_publishable_local_auth_tests";
export const firstUserId = "11111111-1111-4111-8111-111111111111";
export const secondUserId = "22222222-2222-4222-8222-222222222222";

/** Crea usuarios y transporte HTTP sintéticos que implementan el contrato mínimo del SDK de Auth. */
export function createAuthFixture() {
  const now = new Date().toISOString();
  const users = new Map([
    [
      firstUserId,
      {
        id: firstUserId,
        aud: "authenticated",
        role: "authenticated",
        email: "ana@example.test",
        email_confirmed_at: now,
        created_at: now,
        app_metadata: {},
        user_metadata: {},
      },
    ],
    [
      secondUserId,
      {
        id: secondUserId,
        aud: "authenticated",
        role: "authenticated",
        email: "beto@example.test",
        email_confirmed_at: now,
        created_at: now,
        app_metadata: {},
        user_metadata: {},
      },
    ],
  ]);
  const profiles = new Map(
    [...users].map(([id, user]) => [
      id,
      {
        id,
        display_name: user.email.startsWith("ana")
          ? "Ana Prueba"
          : "Beto Prueba",
        avatar_path: null,
        created_at: now,
        updated_at: now,
      },
    ]),
  );
  const files = new Set();
  const requests = [];
  const failure = {
    profileWrite: false,
    cleanup: false,
    upload: false,
    profileRead: false,
    logout: false,
  };
  /** Crea un JWT sintético solo para el transporte local; no es una credencial aceptada por Supabase. */
  const token = (id) =>
    `${Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ sub: id, aud: "authenticated", role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.local_test_signature`;
  /** Construye una respuesta de sesión del fixture con el usuario y expiración sintéticos. */
  const session = (id = firstUserId) => ({
    access_token: token(id),
    refresh_token: `fixture-refresh-${id}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: users.get(id),
  });
  /** Serializa una respuesta HTTP del fixture con estado y cabeceras que espera el SDK real. */
  const reply = (data, status = 200) =>
    new Response(data === undefined ? null : JSON.stringify(data), {
      status,
      headers: {
        "content-type": "application/json",
        "x-supabase-api-version": "2024-01-01",
      },
    });
  /** Devuelve una respuesta HTTP 403 del transporte simulado para ejercitar el manejo de permisos. */
  const denied = () =>
    reply({ code: "42501", message: "denied by fixture" }, 403);
  /** Lee el sub del token de prueba para seleccionar al usuario del fixture; no se utiliza en producción. */
  function getIdentity(headers) {
    const jwt = headers.get("authorization")?.replace(/^Bearer /i, "");
    try {
      return JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString())
        .sub;
    } catch {
      return null;
    }
  }
  /** Responde al contrato HTTP del SDK con mapas y permisos simulados; la seguridad efectiva se verifica además en SQL. */
  async function fetchFixture(input, options = {}) {
    const url = new URL(
      typeof input === "string" || input instanceof URL ? input : input.url,
    );
    const headers = new Headers(options.headers);
    const method = options.method ?? "GET";
    let body = options.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        /* binary/text body */
      }
    }
    requests.push({ url, method, body, headers });
    const id = getIdentity(headers);
    const user = users.get(id);
    if (url.pathname === "/rest/v1/rpc/account_safety_status")
      return reply({ suspended: false, admin: false });
    if (url.pathname === "/rest/v1/rpc/contact_status") return reply(true);
    if (url.pathname === "/rest/v1/user_blocks") return reply([]);
    if (
      url.pathname === "/functions/v1/process-image" &&
      body instanceof FormData &&
      body.get("bucket") === "avatars"
    ) {
      if (failure.upload || !user?.email_confirmed_at) return denied();
      const path = `${id}/${crypto.randomUUID()}.webp`;
      files.add(path);
      return reply({ path, bytes: 100, contentType: "image/webp" });
    }
    if (url.pathname === "/auth/v1/signup") {
      return reply({
        id: crypto.randomUUID(),
        aud: "authenticated",
        email: body.email,
        user_metadata: body.data,
        identities: [],
      });
    }
    if (url.pathname === "/auth/v1/token") {
      if (url.searchParams.get("grant_type") === "refresh_token") {
        const refreshedId = body.refresh_token?.replace("fixture-refresh-", "");
        return users.has(refreshedId)
          ? reply(session(refreshedId))
          : reply({ code: "refresh_token_not_found", msg: "expired" }, 400);
      }
      const found = [...users.values()].find(
        (item) => item.email === body.email,
      );
      if (!found || body.password !== "Prueba-12345")
        return reply({ code: "invalid_credentials", msg: "invalid" }, 400);
      return reply(session(found.id));
    }
    if (["/auth/v1/recover", "/auth/v1/resend"].includes(url.pathname))
      return reply({});
    if (url.pathname === "/auth/v1/user") {
      if (!user)
        return reply({ code: "session_not_found", msg: "no session" }, 401);
      return reply(user);
    }
    if (url.pathname === "/auth/v1/logout")
      return failure.logout
        ? reply({ msg: "offline" }, 503)
        : reply(undefined, 204);
    if (url.pathname === "/rest/v1/profiles") {
      const profileId = url.searchParams.get("id")?.replace(/^eq\./, "");
      const row = profiles.get(profileId);
      if (method === "GET") {
        if (failure.profileRead)
          return reply({ message: "offline", code: "test_offline" }, 503);
        return reply(row ? [row] : []);
      }
      if (!user?.email_confirmed_at || profileId !== user.id) return denied();
      if (failure.profileWrite) return denied();
      if (body.avatar_path && !files.has(body.avatar_path)) return denied();
      if (body.avatar_path && !body.avatar_path.startsWith(`${id}/`))
        return denied();
      Object.assign(row, body, { updated_at: new Date().toISOString() });
      return reply({ ...row });
    }
    if (url.pathname.startsWith("/storage/v1/object/sign/avatars/")) {
      const path = decodeURIComponent(
        url.pathname.slice("/storage/v1/object/sign/avatars/".length),
      );
      return files.has(path)
        ? reply({ signedURL: `/object/sign/avatars/${path}?token=fixture` })
        : denied();
    }
    if (url.pathname === "/storage/v1/object/avatars" && method === "DELETE") {
      if (failure.cleanup) return reply({ message: "cleanup pending" }, 503);
      for (const path of body.prefixes) {
        if (
          !user ||
          !path.startsWith(`${id}/`) ||
          [...profiles.values()].some((profile) => profile.avatar_path === path)
        )
          return denied();
        files.delete(path);
      }
      return reply(body.prefixes.map((name) => ({ name })));
    }
    if (
      url.pathname.startsWith("/storage/v1/object/avatars/") &&
      method === "POST"
    ) {
      const path = decodeURIComponent(
        url.pathname.slice("/storage/v1/object/avatars/".length),
      );
      if (
        failure.upload ||
        !user?.email_confirmed_at ||
        !path.startsWith(`${id}/`)
      )
        return denied();
      files.add(path);
      return reply({ Key: `avatars/${path}` });
    }
    return reply(
      { message: `Unsupported fixture endpoint: ${method} ${url.pathname}` },
      404,
    );
  }
  return {
    fetch: fetchFixture,
    profiles,
    users,
    files,
    requests,
    failure,
    session,
  };
}
