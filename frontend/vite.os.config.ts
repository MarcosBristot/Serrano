/**
 * Serrano OS (gestão interna): segunda entrada do mesmo frontend, publicada em outro endereço.
 * (Fora do tsconfig: usa APIs do Node; o Vite transpila sozinho.)
 * Reaproveita src/lib, src/componentes e o tema do painel; o código próprio fica em src/os.
 *   npm run dev:os    -> http://localhost:5174
 *   npm run build:os  -> dist-os/ (os.html vira index.html)
 */
import { rename } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const SAIDA = "dist-os";
const aqui = (caminho: string) => fileURLToPath(new URL(caminho, import.meta.url));

/** Rotas do React Router (/equipe, /clientes/123) caem no os.html, como o "SPA fallback". */
function entradaOs(): Plugin {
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
    },
  };
}

export default defineConfig({
  plugins: [react(), entradaOs()],
  server: { port: 5174, strictPort: true },
  build: {
    outDir: SAIDA,
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
    rollupOptions: { input: aqui("./os.html") },
  },
});
