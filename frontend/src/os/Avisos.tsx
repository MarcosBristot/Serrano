/** Sino de avisos: tarefas recebidas, comentários, conclusões e prazos. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { api } from "../lib/api";
import { haQuanto } from "../lib/formato";
import type { Notificacao } from "./tarefas";

export function Avisos({ alinhar = "esquerda" }: { alinhar?: "esquerda" | "direita" }) {
  const qc = useQueryClient();
  const navegar = useNavigate();
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const avisos = useQuery({
    queryKey: ["os", "notificacoes"],
    queryFn: () => api<{ nao_lidas: number; itens: Notificacao[] }>("/os/notificacoes"),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const ler = useMutation({
    mutationFn: (ids?: number[]) => api("/os/notificacoes/lidas", { metodo: "POST", corpo: { ids: ids ?? null } }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["os", "notificacoes"] }),
  });
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);

  const n = avisos.data?.nao_lidas ?? 0;
  useEffect(() => {
    document.title = n ? `(${n}) Bolicho Serrano` : "Bolicho Serrano";
  }, [n]);

  return (
    <div className="relative" ref={caixa}>
      <button onClick={() => setAberto(!aberto)} className="relative rounded-lg p-2 text-folha-900/70 hover:bg-white/5 hover:text-folha-950" aria-label={`Avisos${n ? ` (${n} não lidos)` : ""}`}>
        <Bell size={18} />
        {n > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">{n > 9 ? "9+" : n}</span>}
      </button>
      {aberto && (
        <div className={`absolute z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/10 bg-noite-900 shadow-2xl ${alinhar === "direita" ? "right-0" : "left-0"}`}>
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
            <span className="text-sm font-bold">Avisos</span>
            {n > 0 && <button className="text-xs text-broto-300 hover:underline" onClick={() => ler.mutate(undefined)}>Marcar todos como lidos</button>}
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {(avisos.data?.itens ?? []).length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-folha-900/50">Nenhum aviso por enquanto.</p>
            ) : (avisos.data?.itens ?? []).map((a) => (
              <button
                key={a.id}
                onClick={() => {
                  if (!a.lida_em) ler.mutate([a.id]);
                  setAberto(false);
                  if (a.link) navegar(a.link);
                }}
                className={`block w-full border-b border-white/5 px-4 py-2.5 text-left text-sm hover:bg-white/[0.04] ${a.lida_em ? "text-folha-900/50" : ""}`}
              >
                <div className="flex gap-2">
                  {!a.lida_em && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-broto-400" />}
                  <span className="flex-1">{a.texto}</span>
                </div>
                <div className="mt-0.5 pl-4 text-[11px] text-folha-900/40">{haQuanto(a.criado_em)}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
