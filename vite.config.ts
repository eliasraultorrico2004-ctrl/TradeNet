/**
 * vite.config.ts
 * Configuración de desarrollo y compilación. Integra React, valida variables públicas e incluye CSP y cabeceras tanto en Vite como en dist/_headers.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import {
  browserSecurityHeaders,
  metaPolicy,
  validatePublicEnvironment,
} from "./config/browser-security.ts";

export default defineConfig(({ mode, command, isPreview }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  validatePublicEnvironment(env);
  const development = command === "serve" && !isPreview;
  const headers = browserSecurityHeaders(env.VITE_SUPABASE_URL, development);
  return {
    plugins: [
      react(),
      {
        name: "tradenet-browser-security",
        /** Inyecta la política CSP compatible con etiqueta meta en el HTML que sirve o compila Vite. */
        transformIndexHtml() {
          return [
            {
              tag: "meta",
              attrs: {
                "http-equiv": "Content-Security-Policy",
                content: metaPolicy(headers["Content-Security-Policy"]),
              },
              injectTo: "head-prepend" as const,
            },
          ];
        },
        /** Emite dist/_headers con las cabeceras de seguridad para el alojamiento estático compatible. */
        generateBundle() {
          this.emitFile({
            type: "asset",
            fileName: "_headers",
            source:
              "/*\n" +
              Object.entries(headers)
                .map(([key, value]) => `  ${key}: ${value}`)
                .join("\n") +
              "\n",
          });
        },
      },
    ],
    server: {
      port: 5173,
      strictPort: true,
      headers,
      watch: { ignored: ["**/.npm-cache/**"] },
    },
    preview: { headers },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: "supabase", test: /node_modules[\\/]@supabase[\\/]/ },
            ],
          },
        },
      },
    },
  };
});
