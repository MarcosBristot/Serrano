/** Login (Supabase) + organização ativa + filtros globais de período. */
import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { api, orgAtiva } from "../lib/api";
import { isoDia } from "../lib/formato";
import { capturarDoEndereco, sairLocal, tokenLocal } from "../lib/loginLocal";
import { supabase } from "../lib/supabase";
import type { Me, Papel } from "../lib/tipos";

interface Ctx {
  sessao: Session | null;
  carregando: boolean;
  me: Me | undefined;
  org: Me["organizacoes"][number] | undefined;
  papel: Papel | undefined;
  trocarOrg: (id: string) => void;
  sair: () => Promise<void>;
}

const Contexto = createContext<Ctx | null>(null);

export function SessaoProvider({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Session | null>(null);
  const [pronto, setPronto] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    // Link de login offline colado com o painel já aberto: recarrega para entrar com ele.
    const aoMudarEndereco = () => {
      if (window.location.hash.includes("login-local=")) window.location.reload();
    };
    window.addEventListener("hashchange", aoMudarEndereco);

    // Login offline: o token local substitui a sessão do Supabase (não precisa de internet).
    capturarDoEndereco();
    const local = tokenLocal();
    if (local) {
      setSessao({ access_token: local.token, user: { id: local.sub, email: local.email } } as unknown as Session);
      setPronto(true);
      return () => window.removeEventListener("hashchange", aoMudarEndereco);
    }
    supabase.auth.getSession().then(({ data }) => {
      setSessao(data.session);
      setPronto(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessao(s));
    return () => {
      window.removeEventListener("hashchange", aoMudarEndereco);
      data.subscription.unsubscribe();
    };
  }, []);

  const me = useQuery({
    queryKey: ["me", sessao?.user.id],
    queryFn: () => api<Me>("/me"),
    enabled: Boolean(sessao),
  });

  // A fazenda ativa fica também no estado: trocar não muda a lista do /me, então só o
  // localStorage não faria a tela recalcular o nome.
  const [ativa, setAtiva] = useState<string | null>(orgAtiva.get());
  const org = useMemo(() => {
    const lista = me.data?.organizacoes ?? [];
    return lista.find((o) => o.organizacao_id === ativa) ?? lista[0];
  }, [me.data, ativa]);

  useEffect(() => {
    if (org) orgAtiva.set(org.organizacao_id);
  }, [org]);

  const valor: Ctx = {
    sessao,
    carregando: !pronto || (Boolean(sessao) && me.isLoading),
    me: me.data,
    org,
    papel: org?.papel,
    trocarOrg: (id) => {
      orgAtiva.set(id);
      setAtiva(id);
      qc.invalidateQueries();
    },
    sair: async () => {
      orgAtiva.set(null);
      setAtiva(null);
      if (tokenLocal()) {
        sairLocal();
        setSessao(null);
      } else {
        await supabase.auth.signOut();
      }
      qc.clear();
    },
  };
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSessao(): Ctx {
  const c = useContext(Contexto);
  if (!c) throw new Error("useSessao fora do SessaoProvider");
  return c;
}

// ------------------------------------------------------------------ filtros de período
export type Preset = "7d" | "30d" | "90d" | "safra" | "12m" | "tudo";
export interface Periodo {
  preset: Preset;
  inicio?: string;
  fim?: string;
}

export function periodoDe(preset: Preset, hoje = new Date()): Periodo {
  const menos = (dias: number) => isoDia(new Date(hoje.getTime() - dias * 86_400_000));
  switch (preset) {
    case "7d":
      return { preset, inicio: menos(6), fim: isoDia(hoje) };
    case "30d":
      return { preset, inicio: menos(29), fim: isoDia(hoje) };
    case "90d":
      return { preset, inicio: menos(89), fim: isoDia(hoje) };
    case "12m":
      return { preset, inicio: menos(364), fim: isoDia(hoje) };
    case "safra": {
      const ano = hoje.getMonth() >= 6 ? hoje.getFullYear() : hoje.getFullYear() - 1;
      return { preset, inicio: `${ano}-07-01`, fim: isoDia(hoje) };
    }
    default:
      return { preset: "tudo" };
  }
}

const CtxPeriodo = createContext<{ periodo: Periodo; setPreset: (p: Preset) => void } | null>(null);

export function PeriodoProvider({ children }: { children: ReactNode }) {
  const [periodo, setPeriodo] = useState<Periodo>(() => periodoDe("tudo"));
  return (
    <CtxPeriodo.Provider value={{ periodo, setPreset: (p) => setPeriodo(periodoDe(p)) }}>
      {children}
    </CtxPeriodo.Provider>
  );
}

export function usePeriodo() {
  const c = useContext(CtxPeriodo);
  if (!c) throw new Error("usePeriodo fora do PeriodoProvider");
  return c;
}
