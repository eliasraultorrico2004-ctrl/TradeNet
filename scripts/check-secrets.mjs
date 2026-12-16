/**
 * scripts/check-secrets.mjs
 * Escaneo local con Gitleaks de versión y SHA256 fijados. Redacta hallazgos y falla si el escaneo es incompleto; puede revisar archivos o historial Git.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Official release, pinned version and SHA256. No repository contents are uploaded.
const version = "8.30.1";
const platforms = {
  "win32-x64": [
    "windows_x64.zip",
    "d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e",
  ],
  "linux-x64": [
    "linux_x64.tar.gz",
    "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb",
  ],
};
const target = platforms[`${process.platform}-${process.arch}`];
if (!target)
  throw new Error("Este comprobador admite Windows x64 y Linux x64.");
const root = fileURLToPath(new URL("../", import.meta.url));
const directory = resolve(
  root,
  ".npm-cache",
  "security-tools",
  `gitleaks-${version}-${process.platform}`,
);
await mkdir(directory, { recursive: true });
const name = `gitleaks_${version}_${target[0]}`;
const archive = resolve(directory, name);
let bytes;
try {
  bytes = await readFile(archive);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
if (!bytes) {
  const response = await fetch(
    `https://github.com/gitleaks/gitleaks/releases/download/v${version}/${name}`,
    {
      signal: AbortSignal.timeout(90000),
    },
  );
  if (!response.ok)
    throw new Error(`No se pudo descargar Gitleaks: HTTP ${response.status}`);
  bytes = Buffer.from(await response.arrayBuffer());
}
if (createHash("sha256").update(bytes).digest("hex") !== target[1]) {
  throw new Error(
    "La descarga de Gitleaks no coincide con el SHA256 fijado. No se ejecutó.",
  );
}
await writeFile(archive, bytes);
const binaryName = process.platform === "win32" ? "gitleaks.exe" : "gitleaks";
const extraction = spawnSync(
  "tar",
  ["-xf", archive, "-C", directory, binaryName],
  { stdio: "inherit", shell: false },
);
if (extraction.error) throw extraction.error;
if (extraction.status !== 0) throw new Error("No se pudo extraer Gitleaks.");
const args = process.argv.includes("--history")
  ? ["git", "--log-opts=--all --no-textconv --no-ext-diff"]
  : ["dir"];
const reportPath = resolve(
  directory,
  process.argv.includes("--history")
    ? "history.redacted.json"
    : "current.redacted.json",
);
args.push(
  "--redact=100",
  "--no-banner",
  "--ignore-gitleaks-allow",
  "--report-format=json",
  "--report-path",
  reportPath,
  "--config",
  resolve(root, ".gitleaks.toml"),
  root,
);
const result = spawnSync(resolve(directory, binaryName), args, {
  cwd: root,
  encoding: "utf8",
  maxBuffer: 16 * 1024 * 1024,
  shell: false,
});
if (result.error) throw result.error;
process.stdout.write(result.stdout ?? "");
process.stderr.write(result.stderr ?? "");
// A partial scan is a failure even if the scanner reports no findings.
if (/\bERR\b/.test(result.stderr ?? ""))
  throw new Error("Gitleaks no pudo completar la revisión.");
if (result.status === 1) {
  const findings = JSON.parse(await readFile(reportPath, "utf8"));
  for (const finding of findings)
    console.error(`${finding.RuleID}: ${finding.File}:${finding.StartLine}`);
}
process.exitCode = result.status ?? 1;
