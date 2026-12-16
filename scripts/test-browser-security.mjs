/**
 * scripts/test-browser-security.mjs
 * Pruebas de CSP, cabeceras, variables públicas y análisis de enlaces. Comprueban que las protecciones no dependan solo de controles visibles.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  browserSecurityHeaders,
  metaPolicy,
  validatePublicEnvironment,
} from "../config/browser-security.ts";
import { safeLinkParts } from "../src/lib/safe-links.ts";

const origin = "https://tradenet.example";
test("URL parsing never turns executable schemes or credential tricks into links", () => {
  for (const value of [
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "https://tradenet.example@fraude.example/",
    "https://example.com\\@evil.example/",
    "https://fraude.example/\u202eocnab",
    "https://",
    "<img src=x onerror=alert(1)>",
  ]) {
    assert.ok(
      safeLinkParts(value, origin).every((part) => !part.href),
      value,
    );
    assert.equal(
      safeLinkParts(value, origin)
        .map((part) => part.text)
        .join(""),
      value,
    );
  }
});
test("the warning receives the actual canonical destination, not a claimed brand", () => {
  const [part] = safeLinkParts(
    "https://tradenet.example.evil.example/login",
    origin,
  );
  assert.equal(part.host, "tradenet.example.evil.example");
  assert.equal(part.external, true);
  const idn = safeLinkParts("https://раypal.example/", origin)[0];
  assert.match(idn.host, /^xn--/);
  assert.equal(
    safeLinkParts("https://tradenet.example:8443/path", origin)[0].external,
    true,
  );
  assert.equal(safeLinkParts(`${origin}/explorar`, origin)[0].external, false);
  assert.equal(safeLinkParts("http://example.com/", origin)[0].insecure, true);
});
test("link detection preserves prose, punctuation, multiple links, and balanced paths", () => {
  const text =
    "Ver (https://example.com/a_(b)). Después www.example.org, gracias.";
  const parts = safeLinkParts(text, origin);
  assert.equal(parts.map((part) => part.text).join(""), text);
  assert.deepEqual(
    parts.filter((part) => part.href).map((part) => part.href),
    ["https://example.com/a_(b)", "https://www.example.org/"],
  );
});
test("production CSP restricts scripts, data connections, frames and form destinations", () => {
  const headers = browserSecurityHeaders("https://project.supabase.co");
  const csp = headers["Content-Security-Policy"];
  const script = csp.split("; ").find((line) => line.startsWith("script-src "));
  assert.ok(
    !script.includes("unsafe-inline") &&
      !script.includes("unsafe-eval") &&
      !script.includes("*"),
  );
  assert.match(script, /https:\/\/challenges\.cloudflare\.com/);
  assert.match(
    csp,
    /connect-src 'self' https:\/\/challenges\.cloudflare\.com https:\/\/project\.supabase\.co wss:\/\/project\.supabase\.co/,
  );
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /form-action 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /https:\/\/fonts\.googleapis\.com/);
  assert.match(csp, /https:\/\/fonts\.gstatic\.com/);
  assert.equal(headers["X-Frame-Options"], "DENY");
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
  assert.equal(headers["Referrer-Policy"], "no-referrer");
  assert.ok(!metaPolicy(csp).includes("frame-ancestors"));
});
test("localhost exceptions are limited to development and public secrets fail closed", () => {
  assert.throws(() => browserSecurityHeaders("http://127.0.0.1:54322"));
  assert.throws(() =>
    browserSecurityHeaders("https://example.com/; script-src *"),
  );
  const dev = browserSecurityHeaders("http://127.0.0.1:54322", true)[
    "Content-Security-Policy"
  ];
  assert.match(dev, /http:\/\/127\.0\.0\.1:54322/);
  assert.match(dev, /ws:\/\/127\.0\.0\.1:\*/);
  assert.throws(
    () => validatePublicEnvironment({ VITE_SECRET_KEY: "not-a-real-secret" }),
    /Variable pública/,
  );
  assert.throws(
    () =>
      validatePublicEnvironment({
        VITE_SUPABASE_PUBLISHABLE_KEY: "not-public",
      }),
    /publicable/,
  );
  validatePublicEnvironment({
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
    VITE_TURNSTILE_SITE_KEY: "public",
  });
});
