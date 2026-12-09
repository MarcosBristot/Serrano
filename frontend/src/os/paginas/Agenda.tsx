/** Agenda: tarefas (pelo prazo) e reuniões num calendário mensal. */
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { Cabecalho, Carregando, Erro } from "../../componentes/ui";
import { api } from "../../lib/api";
import { useResponsaveis } from "../consultas";
import { useSessaoOs } from "../sessao";
import { COR_PROJETO, horaCurta, type Reuniao, type Tarefa } from "../tarefas";
import { DetalheTarefa, useTarefaAberta } from "./Tarefas";

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const chaveDia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export default function Agenda() {
  const { pode, eu } = useSessaoOs();
  const navegar = useNavigate();
  const time = useResponsaveis();
  const { aberta, abrir } = useTarefaAberta();
  const [mes, setMes] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [pessoa, setPessoa] = useState<string>("eu");

  const dias = useMemo(() => {
    const ini = new Date(mes);
    ini.setDate(1 - ini.getDay());
    return Array.from({ length: 42 }, (_, i) => new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + i));
  }, [mes]);
  const de = dias[0];
  const ate = new Date(dias[41].getFullYear(), dias[41].getMonth(), dias[41].getDate() + 1);

  const verTime = pode("projetos");
  const tarefas = useQuery({
    queryKey: ["os", "tarefas", "agenda", pessoa],
    queryFn: () => api<Tarefa[]>("/os/tarefas", {
      params: pessoa === "eu" || !verTime ? { escopo: "minhas" } : { escopo: "todas", responsavel_id: pessoa || undefined },
    }),
  });
  const reunioes = useQuery({
    queryKey: ["os", "reunioes", "agenda", de.toISOString(), pessoa],
    queryFn: () => api<Reuniao[]>("/os/reunioes", { params: { de: de.toISOString(), ate: ate.toISOString(), minhas: pessoa === "eu" } }),
  });

  const porDia = useMemo(() => {
    const m = new Map<string, { tarefas: Tarefa[]; reunioes: Reuniao[] }>();
    const slot = (k: string) => m.get(k) ?? m.set(k, { tarefas: [], reunioes: [] }).get(k)!;
    for (const t of tarefas.data ?? []) if (t.prazo && t.status !== "cancelada") slot(t.prazo).tarefas.push(t);
    for (const r of reunioes.data ?? []) {
      if (pessoa && pessoa !== "eu" && !r.participantes.includes(pessoa)) continue;
      slot(chaveDia(new Date(r.inicio))).reunioes.push(r);
    }
    for (const v of m.values()) v.reunioes.sort((a, b) => a.inicio.localeCompare(b.inicio));
    return m;
  }, [tarefas.data, reunioes.data, pessoa]);

  const hoje = chaveDia(new Date());
  const mover = (n: number) => setMes(new Date(mes.getFullYear(), mes.getMonth() + n, 1));

  return (
    <>
      <Cabecalho titulo="Agenda" sub="Prazos das tarefas e reuniões do mês." />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button className="btn-secundario !px-2 !py-1.5" onClick={() => mover(-1)} aria-label="Mês anterior"><ChevronLeft size={16} /></button>
          <h2 className="min-w-[170px] text-center text-lg font-bold first-letter:uppercase">{mes.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</h2>
          <button className="btn-secundario !px-2 !py-1.5" onClick={() => mover(1)} aria-label="Próximo mês"><ChevronRight size={16} /></button>
          <button className="text-sm text-broto-300 hover:underline" onClick={() => { const d = new Date(); setMes(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Hoje</button>
        </div>
        {verTime && (
          <select className="campo !w-auto !py-2" value={pessoa} onChange={(e) => setPessoa(e.target.value)} aria-label="De quem">
            <option value="eu">Minha agenda</option>
            <option value="">Todo o time</option>
            {(time.data ?? []).filter((p) => p.id !== eu?.id).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        )}
      </div>
      {tarefas.error || reunioes.error ? <Erro erro={tarefas.error ?? reunioes.error} /> : tarefas.isLoading ? <Carregando /> : (
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <div className="grid min-w-[760px] grid-cols-7 overflow-hidden rounded-2xl border border-white/10">
            {DIAS.map((d) => <div key={d} className="border-b border-white/10 bg-white/[0.03] py-2 text-center text-xs font-bold uppercase text-folha-900/55">{d}</div>)}
            {dias.map((d) => {
              const k = chaveDia(d);
              const doMes = d.getMonth() === mes.getMonth();
              const itens = porDia.get(k);
              const atrasado = k < hoje;
              return (
                <div key={k} className={`min-h-[110px] border-b border-r border-white/5 p-1.5 ${doMes ? "" : "bg-black/20 opacity-50"}`}>
                  <div className={`mb-1 text-right text-xs ${k === hoje ? "font-extrabold text-broto-300" : "text-folha-900/55"}`}>
                    {k === hoje ? <span className="rounded-full bg-broto-500 px-1.5 py-0.5 text-noite-950">{d.getDate()}</span> : d.getDate()}
                  </div>
                  <div className="space-y-1">
                    {itens?.reunioes.map((r) => (
                      <button key={r.id} onClick={() => navegar(`/reunioes/${r.id}`)} className="flex w-full items-center gap-1 truncate rounded-md bg-violet-400/15 px-1.5 py-0.5 text-left text-[11px] text-violet-200 hover:bg-violet-400/25" title={r.titulo}>
                        <Users size={10} className="shrink-0" /><span className="truncate">{horaCurta(r.inicio)} {r.titulo}</span>
                      </button>
                    ))}
                    {itens?.tarefas.map((t) => {
                      const feita = t.status === "feito";
                      return (
                        <button
                          key={t.id}
                          onClick={() => abrir(t.id)}
                          title={`${t.titulo}${t.responsavel_nome ? ` · ${t.responsavel_nome}` : ""}`}
                          className={`flex w-full items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-left text-[11px] ring-1 ring-inset ${feita ? "text-folha-900/40 line-through ring-white/5" : atrasado ? "bg-rose-400/10 text-rose-200 ring-rose-400/20" : "bg-white/5 ring-white/10 hover:bg-white/10"}`}
                        >
                          {t.projeto_cor && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${COR_PROJETO[t.projeto_cor]}`} />}
                          <span className="truncate">{t.titulo}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {aberta && <DetalheTarefa id={aberta} aoFechar={() => abrir(null)} />}
    </>
  );
}
