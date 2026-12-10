import "../index.css";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import { ErroApi } from "../lib/api";
import { Falha, instalarRecarga } from "./Falha";
import OsApp from "./OsApp";
import { SessaoOsProvider } from "./sessao";

instalarRecarga();

const qc = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (n, e) => !(e instanceof ErroApi && e.status < 500) && n < 2,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <SessaoOsProvider>
          <Falha>
            <OsApp />
          </Falha>
        </SessaoOsProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
