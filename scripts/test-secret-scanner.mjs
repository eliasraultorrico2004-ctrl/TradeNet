/**
 * scripts/test-secret-scanner.mjs
 * Pruebas de las reglas de detección de secretos con ejemplos sintéticos. Nunca utiliza credenciales reales y elimina el entorno temporal al terminar.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const binary = resolve(
  ".npm-cache",
  "security-tools",
  `gitleaks-8.30.1-${process.platform}`,
  process.platform === "win32" ? "gitleaks.exe" : "gitleaks",
);
/** Ejecuta el detector sobre los archivos temporales del escenario con hallazgos redactados. */
function scan(input) {
  const result = spawnSync(
    binary,
    ["stdin", "--redact=100", "--no-banner", "--config", ".gitleaks.toml"],
    { input, encoding: "utf8", shell: false },
  );
  if (result.error)
    throw new Error(
      "Ejecuta primero npm run security:secrets para preparar el escáner.",
    );
  assert.ok(!/\bERR\b/.test(result.stderr));
  return result.status;
}
// Generated synthetic values, never credentials for any account or service.
const suffix = "A9Z1b2C3d4E5f6G7h8J9k0L1m2N3p4Q5";
test("the scanner rejects server keys while allowing public client keys", () => {
  assert.equal(scan(`api_key = "${["sb", "secret", suffix].join("_")}"`), 1);
  assert.equal(
    scan(`api_key = "${["sb", "publishable", suffix].join("_")}"`),
    0,
  );
});
test("a privileged legacy JWT is detected without exposing the sample", () => {
  /** Construye una representación codificada sintética para comprobar detección de secretos. */
  const encoded = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const sample = [
    encoded({ alg: "HS256", typ: "JWT" }),
    encoded({ role: "service_role", iss: "supabase", exp: 2000000000 }),
    "NotARealSignatureForThisSyntheticTestOnly",
  ].join(".");
  assert.equal(scan(`api_key = "${sample}"`), 1);
});
