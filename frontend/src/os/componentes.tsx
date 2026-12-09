/** Peças reaproveitadas pelas telas do OS: gaveta lateral e linha do tempo. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, MessageCircle, Phone, StickyNote, Users, X, Zap, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Carregando, Erro } from "../componentes/ui";
import { api } from "../lib/api";
import { dataHora } from "../lib/formato";
import type { RegistroHistorico } from "./tipos";

export function Gaveta({ titulo, sub, aoFechar, children, largura = "max-w-xl" }: {
  titulo: ReactNode; sub?: ReactNode; aoFechar: () => void; children: ReactNode; largura?: string;
}) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={aoFechar} />
      <div className={`relative h-full w-full ${largura} overflow-y-auto border-l border-white/10 bg-noite-900 p-6`}>
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold">{titulo}</h2>
            {sub && <div className="text-sm text-folha-900/60">{sub}</div>}
          </div>
          <button onClick={aoFechar} aria-label="Fechar" className="text-folha-900/60 hover:text-folha-950"><X /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

const TIPOS: { tipo: RegistroHistorico["tipo"]; rotulo: string; icone: LucideIcon }[] = [
  { tipo: "nota", rotulo: "Nota", icone: StickyNote },
  { tipo: "ligacao", rotulo: "Ligação", icone: Phone },
  { tipo: "whatsapp", rotulo: "WhatsApp", icone: MessageCircle },
  { tipo: "reuniao", rotulo: "Reunião", icone: Users },
  { tipo: "email", rotulo: "E-mail", icone: Mail },
];
const ICONE: Partial<Record<RegistroHistorico["tipo"], LucideIcon>> = Object.fromEntries(
  TIPOS.map((t) => [t.tipo, t.icone]),
);

/** Histórico de uma entidade (conta, oportunidade...) com campo para registrar contato. */
export function LinhaDoTempo({ entidade, id, podeRegistrar }: { entidade: string; id: string; podeRegistrar: boolean }) {
  const qc = useQueryClient();
  const chave = ["os", "historico", entidade, id];
  const lista = useQuery({ queryKey: chave, queryFn: () => api<RegistroHistorico[]>(`/os/historico/${entidade}/${id}`) });
  const [tipo, setTipo] = useState<RegistroHistorico["tipo"]>("nota");
  const [texto, setTexto] = useState("");
  const registrar = useMutation({
    mutationFn: () => api(`/os/historico/${entidade}/${id}`, { metodo: "POST", corpo: { tipo, texto } }),
    onSuccess: () => {
      setTexto("");
      qc.invalidateQueries({ queryKey: chave });
    },
  });

  return (
    <div className="space-y-4">
      {podeRegistrar && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (texto.trim()) registrar.mutate();
          }}
        >
          <div className="flex flex-wrap gap-1">
            {TIPOS.map(({ tipo: t, rotulo, icone: Icone }) => (
              <button
                key={t}
                type="button"
                onClick={() => setTipo(t)}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ring-1 ${tipo === t ? "bg-broto-500/20 text-broto-200 ring-broto-400/40" : "text-folha-900/60 ring-white/10 hover:text-folha-950"}`}
              >
                <Icone size={13} /> {rotulo}
              </button>
            ))}
          </div>
          <textarea
            className="campo min-h-[70px]"
            placeholder="O que aconteceu? Ex.: ligou pedindo proposta para 6 máquinas."
            value={texto}
            maxLength={5000}
            onChange={(e) => setTexto(e.target.value)}
          />
          {registrar.error && <Erro erro={registrar.error} />}
          <div className="flex justify-end">
            <button className="btn-primario !py-1.5" disabled={registrar.isPending || !texto.trim()}>Registrar</button>
          </div>
        </form>
      )}
      {lista.isLoading ? <Carregando /> : lista.error ? <Erro erro={lista.error} /> : (
        <ol className="space-y-3 border-l border-white/10 pl-4">
          {(lista.data ?? []).length === 0 && <li className="text-sm text-folha-900/50">Nada registrado ainda.</li>}
          {(lista.data ?? []).map((h) => {
            const Icone = ICONE[h.tipo] ?? Zap;
            const automatico = h.tipo === "mudanca" || h.tipo === "sistema";
            return (
              <li key={h.id} className="relative text-sm">
                <span className={`absolute -left-[25px] top-0.5 grid h-4 w-4 place-items-center rounded-full ${automatico ? "bg-white/10 text-folha-900/50" : "bg-broto-500/25 text-broto-200"}`}>
                  <Icone size={10} />
                </span>
                <div className={automatico ? "text-folha-900/70" : "whitespace-pre-wrap"}>{h.texto}</div>
                <div className="text-xs text-folha-900/45">
                  {dataHora(h.criado_em)}{!automatico && h.autor_nome ? ` · ${h.autor_nome}` : ""}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
