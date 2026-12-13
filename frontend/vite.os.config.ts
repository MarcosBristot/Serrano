/**
 * Serrano OS (gestão interna): segunda entrada do mesmo frontend, publicada em outro endereço.
 * (Fora do tsconfig: usa APIs do Node; o Vite transpila sozinho.)
 * Reaproveita src/lib, src/componentes e o tema do painel; o código próprio fica em src/os.
 *   npm run dev:os    -> http://localhost:5174
 *   npm run build:os  -> dist-os/ (os.html vira index.html)
 */
import { rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

const SAIDA = "dist-os";
const aqui = (caminho: string) => fileURLToPath(new URL(caminho, import.meta.url));

/** Rotas do React Router (/equipe, /clientes/123) caem no os.html, como o "SPA fallback". */
/**
 * Política de conteúdo (CSP) do Bolicho: só roda script do próprio site e só conversa com a
 * API e o login (Supabase). Se algum dia entrar código malicioso (um arquivo, um texto), ele
 * não consegue carregar script de fora nem mandar a sessão para outro endereço.
 */
export function politicaDeConteudo(env: Record<string, string>): string {
  const origem = (url?: string) => (url ? new URL(url).origin : "");
  const api = origem(env.VITE_API_URL);
  const supa = origem(env.VITE_SUPABASE_URL);
  const conectar = ["'self'", api, supa, supa.replace(/^http/, "ws")].filter(Boolean).join(" ");
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    `connect-src ${conectar}`,
    "frame-src 'self' blob:",
    "object-src 'self' blob:",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

function cabecalhos(env: Record<string, string>): string {
  return [
    "/assets/*",
    "  Cache-Control: public, max-age=31536000, immutable",
    "",
    "/*",
    `  Content-Security-Policy: ${politicaDeConteudo(env)}`,
    "  Strict-Transport-Security: max-age=31536000",
    "  X-Content-Type-Options: nosniff",
    "  Referrer-Policy: strict-origin-when-cross-origin",
    "  X-Frame-Options: DENY",
    "  Permissions-Policy: geolocation=(), camera=(), microphone=()",
    "  Cross-Origin-Opener-Policy: same-origin-allow-popups",
    "",
  ].join("\n");
}

function entradaOs(env: Record<string, string>): Plugin {
  return {
    name: "entrada-os",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = req.url ?? "/";
        const caminho = url.split("?")[0];
        const arquivo = caminho.includes(".") || caminho.startsWith("/@") || caminho.startsWith("/node_modules");
        if (!arquivo && req.headers.accept?.includes("text/html")) req.url = "/os.html";
        next();
      });
    },
    async closeBundle() {
      await rename(aqui(`./${SAIDA}/os.html`), aqui(`./${SAIDA}/index.html`));
      await writeFile(aqui(`./${SAIDA}/_headers`), cabecalhos(env));
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, aqui("."), "VITE_"), ...process.env } as Record<string, string>;
  return {
    plugins: [react(), entradaOs(env)],
    server: { port: 5174, strictPort: true },
    // `vite preview` com a mesma política, para testar o build antes de publicar.
    preview: { headers: { "Content-Security-Policy": politicaDeConteudo(env) } },
    build: {
      outDir: SAIDA,
      emptyOutDir: true,
      chunkSizeWarningLimit: 1500,
      rollupOptions: { input: aqui("./os.html") },
    },
  };
});
