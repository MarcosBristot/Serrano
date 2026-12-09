/** Sessão do Serrano OS: login do Supabase (o mesmo do app) + colaborador em /os/eu. */
import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { api, ErroApi } from "../lib/api";
import { supabase } from "../lib/supabase";
import type { Eu, Modulo, Nivel } from "./tipos";

interface Ctx {
  sessao: Session | null;
  carregando: boolean;
  eu: Eu | undefined;
  erro: unknown;
  pode: (modulo: Modulo, nivel?: Exclude<Nivel, "nenhum">) => boolean;
  sair: () => Promise<void>;
}

const Contexto = createContext<Ctx | null>(null);
const PESO: Record<Nivel, number> = { nenhum: 0, ler: 1, editar: 2 };

export function SessaoOsProvider({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Session | null>(null);
  const [pronto, setPronto] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSessao(data.session);
      setPronto(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessao(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const eu = useQuery({
    queryKey: ["os", "eu", sessao?.user.id],
    queryFn: () => api<Eu>("/os/eu"),
    enabled: Boolean(sessao),
    retry: (n, e) => !(e instanceof ErroApi && e.status < 500) && n < 2,
  });

  const valor: Ctx = {
    sessao,
    carregando: !pronto || (Boolean(sessao) && eu.isLoading),
    eu: eu.data,
    erro: eu.error,
    pode: (modulo, nivel = "ler") => PESO[eu.data?.permissoes[modulo] ?? "nenhum"] >= PESO[nivel],
    sair: async () => {
      await supabase.auth.signOut();
      qc.clear();
    },
  };
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSessaoOs(): Ctx {
  const c = useContext(Contexto);
  if (!c) throw new Error("useSessaoOs fora do SessaoOsProvider");
  return c;
}
