/** Consultas usadas por várias telas do OS. */
import { useQuery } from "@tanstack/react-query";

import { api } from "../lib/api";
import type { Responsavel } from "./crm";

export function useResponsaveis() {
  return useQuery({ queryKey: ["os", "responsaveis"], queryFn: () => api<Responsavel[]>("/os/responsaveis"), staleTime: 60_000 });
}
