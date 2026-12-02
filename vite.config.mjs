import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";

// Pages ship with a strict CSP. Dev builds skip it because Vite's hot reload injects inline code.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data:",
  "media-src 'self' mediastream: blob:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

function contentSecurityPolicy() {
  return {
    name: "lalia-csp",
    apply: "build",
    transformIndexHtml: (html) =>
      html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  };
}

export default defineConfig({
  root: resolve(import.meta.dirname, "src"),
  base: "./",
  plugins: [react(), tailwindcss(), contentSecurityPolicy()],
  server: { port: 5199, strictPort: true },
  build: {
    outDir: resolve(import.meta.dirname, "dist"),
    emptyOutDir: true,
    target: "chrome140",
    assetsInlineLimit: 0, // the audio worklet must load from a file: the CSP forbids data: scripts
    rollupOptions: {
      input: {
        app: resolve(import.meta.dirname, "src/app.html"),
        pill: resolve(import.meta.dirname, "src/pill.html"),
      },
    },
  },
});
