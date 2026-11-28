import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { browserSecurityHeaders, metaPolicy, validatePublicEnvironment } from "./config/browser-security.ts";

export default defineConfig(({ mode, command, isPreview }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  validatePublicEnvironment(env);
  const development = command === "serve" && !isPreview;
  const headers = browserSecurityHeaders(env.VITE_SUPABASE_URL, development);
  return {
  plugins: [react(), {
    name: "tradenet-browser-security",
    transformIndexHtml() {
      return [{ tag: "meta", attrs: {
        "http-equiv": "Content-Security-Policy",
        content: metaPolicy(headers["Content-Security-Policy"]),
      }, injectTo: "head-prepend" as const }];
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "_headers", source:
        "/*\n" + Object.entries(headers).map(([key, value]) => `  ${key}: ${value}`).join("\n") + "\n" });
    },
  }],
  server: { port: 5173, strictPort: true, headers,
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
