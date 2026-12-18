/** Tarefas: comigo (por prazo), pedi a outros e todo o time (por pessoa); lista ou quadro por andamento. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays, Check, CheckSquare, ChevronRight, Columns3, List, MessageSquare, Paperclip, Plus, Repeat, Search, Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Cabecalho, Carregando, Erro, Vazio } from "../../componentes/ui";
import { api } from "../../lib/api";
import { dataHora } from "../../lib/formato";
import { ExcluirRegistro, Gaveta, RegistroExcluido } from "../componentes";
import { CampoComMencao, TextoComMencoes, useMencoes } from "../Mencoes";
import { useSessaoOs } from "../sessao";
import { AnexosTarefa } from "./AnexosTarefa";
import {
  COR_PRIORIDADE, COR_PROJETO, PRIORIDADES, ROTULO_PRIORIDADE, ROTULO_RECORRENCIA, ROTULO_STATUS, STATUS, STATUS_QUADRO,
  isoHoje, prazoTexto,
  type Prioridade, type Projeto, type Recorrencia, type ResumoTarefas, type StatusTarefa, type Tarefa, type TarefaDetalhe,
} from "../tarefas";
import type { RegistroHistorico } from "../tipos";
import { useResponsaveis } from "../consultas";

type Escopo = "minhas" | "delegadas" | "todas";

export function useProjetosAtivos() {
  const { pode } = useSessaoOs();
  return useQuery({
    queryKey: ["os", "projetos", "ativo"],
    queryFn: () => api<Projeto[]>("/os/projetos", { params: { status: "ativo" } }),
    enabled: pode("projetos"),
    staleTime: 60_000,
  });
}

/** Abre a tarefa pelo parâmetro ?t= (o link das notificações usa isso). */
export function useTarefaAberta() {
  const [params, setParams] = useSearchParams();
  const aberta = params.get("t");
  const abrir = (id: string | null) => {
    const p = new URLSearchParams(params);
    if (id) p.set("t", id); else p.delete("t");
    setParams(p, { replace: !id });
  };
  return { aberta, abrir };
}

const VISOES: Record<Escopo, { rotulo: string; explica: string }> = {
  minhas: { rotulo: "Comigo", explica: "O que você precisa fazer, na ordem do prazo." },
  delegadas: { rotulo: "Pedi a outros", explica: "O que você pediu a outras pessoas, separado por quem está fazendo." },
  todas: { rotulo: "Todo o time", explica: "Tudo que está aberto no time, separado por pessoa." },
};

export default function Tarefas() {
  const { pode, eu } = useSessaoOs();
  const [escopo, setEscopo] = useState<Escopo>("minhas");
  const [modo, setModo] = useState<"lista" | "quadro">("lista");
  const [busca, setBusca] = useState("");
  const [pessoa, setPessoa] = useState("");
  const [projeto, setProjeto] = useState("");
  const responsaveis = useResponsaveis();
  const projetos = useProjetosAtivos();
  const { aberta, abrir } = useTarefaAberta();
  const resumo = useQuery({ queryKey: ["os", "tarefas-resumo"], queryFn: () => api<ResumoTarefas>("/os/tarefas-resumo") }).data;

  const tarefas = useQuery({
    queryKey: ["os", "tarefas", escopo, pessoa, projeto, busca],
    queryFn: () => api<Tarefa[]>("/os/tarefas", {
      params: { escopo, responsavel_id: escopo === "todas" ? pessoa || undefined : undefined, projeto_id: projeto || undefined, busca: busca.trim() || undefined },
    }),
    placeholderData: (anterior) => anterior,
  });

  const contagem: Record<Escopo, number | undefined> = {
    minhas: resumo?.minhas_abertas, delegadas: resumo?.delegadas_abertas, todas: resumo?.time_abertas,
  };
  const escopos: Escopo[] = pode("projetos") ? ["minhas", "delegadas", "todas"] : ["minhas", "delegadas"];

  return (
    <>
      <Cabecalho titulo="Tarefas" sub="Quem faz o quê e até quando." />

      <div className="mb-3 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
        {escopos.map((e) => {
          const ativo = escopo === e;
          const atrasadas = e === "minhas" ? resumo?.minhas_atrasadas : e === "todas" ? resumo?.time_atrasadas : undefined;
          return (
            <button
              key={e}
              onClick={() => setEscopo(e)}
              aria-pressed={ativo}
              className={`flex flex-col-reverse items-start justify-between gap-0.5 rounded-xl border px-3 py-2 text-left transition sm:min-w-[10.5rem] sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:py-2.5 ${ativo ? "border-broto-400/60 bg-broto-500/15" : "border-white/10 bg-white/[0.03] hover:border-white/25"}`}
            >
              <span className={`text-xs font-bold sm:text-sm ${ativo ? "text-broto-100" : "text-folha-900/75"}`}>{VISOES[e].rotulo}</span>
              <span className="flex items-baseline gap-2">
                {!!atrasadas && <span className="text-[11px] font-semibold text-rose-300 sm:text-xs">{atrasadas} atrasada{atrasadas > 1 ? "s" : ""}</span>}
                <span className={`text-lg font-extrabold tabular-nums ${ativo ? "text-folha-950" : "text-folha-900/60"}`}>{contagem[e] ?? "–"}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="mb-4 text-sm text-folha-900/60">{VISOES[escopo].explica}</p>

      <NovaTarefaRapida padraoResponsavel={escopo === "todas" && pessoa ? pessoa : escopo === "delegadas" ? "" : eu?.id ?? ""} padraoProjeto={projeto} />

      <div className="mb-4 mt-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-[12rem] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-folha-900/40" />
          <input className="campo !py-2 !pl-9" placeholder="Buscar tarefa…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        {escopo === "todas" && (
          <select className="campo !w-auto !py-2" value={pessoa} onChange={(e) => setPessoa(e.target.value)} aria-label="Filtrar por pessoa">
            <option value="">Todas as pessoas</option>
            {(responsaveis.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
          </select>
        )}
        {(projetos.data ?? []).length > 0 && (
          <select className="campo !w-auto !py-2" value={projeto} onChange={(e) => setProjeto(e.target.value)} aria-label="Filtrar por projeto">
            <option value="">Todos os projetos</option>
            {(projetos.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        )}
        <div className="flex gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
          <button onClick={() => setModo("lista")} className={`aba flex items-center gap-1.5 ${modo === "lista" ? "aba-ativa" : ""}`} title="Ver em lista"><List size={15} /> Lista</button>
          <button onClick={() => setModo("quadro")} className={`aba flex items-center gap-1.5 ${modo === "quadro" ? "aba-ativa" : ""}`} title="Ver em colunas por andamento"><Columns3 size={15} /> Quadro</button>
        </div>
      </div>

      {tarefas.isLoading ? <Carregando /> : tarefas.error ? <Erro erro={tarefas.error} /> : (tarefas.data ?? []).length === 0 ? (
        <Vazio
          titulo={escopo === "minhas" ? "Nada com você agora" : escopo === "delegadas" ? "Você não pediu nada a ninguém" : "Nenhuma tarefa"}
          texto="Use o campo acima para criar uma tarefa."
        />
      ) : modo === "lista" ? (
        <ListaTarefas
          tarefas={tarefas.data ?? []}
          aoAbrir={abrir}
          agrupar={escopo === "minhas" ? "prazo" : "pessoa"}
          revisarPrimeiro={escopo === "delegadas"}
          mostrarResponsavel={escopo !== "minhas"}
        />
      ) : (
        <QuadroTarefas tarefas={tarefas.data ?? []} aoAbrir={abrir} />
      )}
      {aberta && <DetalheTarefa id={aberta} aoFechar={() => abrir(null)} />}
    </>
  );
}

// ------------------------------------------------------------------ criação rápida
export function NovaTarefaRapida({ padraoResponsavel = "", padraoProjeto = "", contaId }: { padraoResponsavel?: string; padraoProjeto?: string; contaId?: string }) {
  const qc = useQueryClient();
  const { eu } = useSessaoOs();
  const responsaveis = useResponsaveis();
  const projetos = useProjetosAtivos();
  const [titulo, setTitulo] = useState("");
  const [responsavel, setResponsavel] = useState(padraoResponsavel);
  const [prazo, setPrazo] = useState("");
  const [prioridade, setPrioridade] = useState<Prioridade>("media");
  const [projeto, setProjeto] = useState(padraoProjeto);
  const [mais, setMais] = useState(false);
  useEffect(() => setResponsavel(padraoResponsavel), [padraoResponsavel]);
  useEffect(() => setProjeto(padraoProjeto), [padraoProjeto]);

  const criar = useMutation({
    mutationFn: () => api<TarefaDetalhe>("/os/tarefas", {
      metodo: "POST",
      corpo: {
        titulo, prioridade, responsavel_id: responsavel || null, prazo: prazo || undefined,
        projeto_id: projeto || undefined, conta_id: contaId,
      },
    }),
    onSuccess: () => {
      setTitulo("");
      qc.invalidateQueries({ queryKey: ["os"] });
    },
  });

  return (
    <form className="cartao p-3" onSubmit={(e) => { e.preventDefault(); if (titulo.trim().length >= 2) criar.mutate(); }}>
      <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
        <div className="flex flex-1 items-center md:min-w-[15rem] gap-2">
          <Plus size={18} className="shrink-0 text-broto-300" />
          <input className="w-full bg-transparent py-1.5 text-sm outline-none placeholder:text-folha-900/40" placeholder="Nova tarefa… ex.: Verificar o cadastro da Fazenda X" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="campo !w-auto !py-1.5 text-sm" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} aria-label="Responsável">
            <option value="">Sem responsável</option>
            {(responsaveis.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.id === eu?.id ? `Eu (${r.nome})` : r.nome}</option>)}
          </select>
          <input type="date" className="campo !w-auto !py-1.5 text-sm" value={prazo} onChange={(e) => setPrazo(e.target.value)} aria-label="Prazo" />
          <button type="button" className="text-xs text-folha-900/55 hover:text-folha-950" onClick={() => setMais(!mais)}>{mais ? "menos" : "mais"}</button>
          <button className="btn-primario !py-1.5" disabled={criar.isPending || titulo.trim().length < 2}>Criar</button>
        </div>
      </div>
      {mais && (
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-white/5 pt-2 text-sm">
          <span className="text-xs text-folha-900/55">Atalhos de prazo:</span>
          {[["Hoje", 0], ["Amanhã", 1], ["Em 1 semana", 7]].map(([r, d]) => (
            <button key={r} type="button" className="rounded-lg px-2 py-0.5 text-xs ring-1 ring-white/10 hover:text-folha-950" onClick={() => setPrazo(isoHoje(d as number))}>{r}</button>
          ))}
          <select className="campo !w-auto !py-1 text-sm" value={prioridade} onChange={(e) => setPrioridade(e.target.value as Prioridade)} aria-label="Prioridade">
            {PRIORIDADES.map((p) => <option key={p} value={p}>Prioridade {ROTULO_PRIORIDADE[p].toLowerCase()}</option>)}
          </select>
          {(projetos.data ?? []).length > 0 && (
            <select className="campo !w-auto !py-1 text-sm" value={projeto} onChange={(e) => setProjeto(e.target.value)} aria-label="Projeto">
              <option value="">Sem projeto</option>
              {(projetos.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          )}
        </div>
      )}
      {criar.error && <div className="mt-2"><Erro erro={criar.error} /></div>}
    </form>
  );
}

// ------------------------------------------------------------------ lista
const fechada = (t: Tarefa) => t.status === "feito" || t.status === "cancelada";

function diasAte(prazo: string): number {
  return Math.round((new Date(prazo + "T00:00:00").getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000);
}

function grupoDe(t: Tarefa): string {
  if (!t.prazo) return "Sem prazo";
  const dias = diasAte(t.prazo);
  if (dias < 0) return "Atrasadas";
  if (dias === 0) return "Hoje";
  if (dias <= 7) return "Próximos 7 dias";
  return "Mais para frente";
}
const ORDEM_GRUPOS = ["Atrasadas", "Hoje", "Próximos 7 dias", "Mais para frente", "Sem prazo"];

interface Grupo { chave: string; titulo: string; tom: string; extra?: string; itens: Tarefa[]; comResponsavel: boolean }

/**
 * Abertas primeiro, agrupadas por prazo ou por pessoa; concluídas ficam recolhidas no fim.
 * ``revisarPrimeiro`` puxa para o topo o que está em revisão (o que espera quem pediu).
 */
export function ListaTarefas({ tarefas, aoAbrir, mostrarResponsavel = true, agrupar = "prazo", revisarPrimeiro = false }: {
  tarefas: Tarefa[]; aoAbrir: (id: string) => void; mostrarResponsavel?: boolean; agrupar?: "prazo" | "pessoa"; revisarPrimeiro?: boolean;
}) {
  const [verConcluidas, setVerConcluidas] = useState(false);
  const { grupos, concluidas } = useMemo(() => {
    const abertas = tarefas.filter((t) => !fechada(t));
    const concluidas = tarefas.filter(fechada);
    const lista: Grupo[] = [];
    let resto = abertas;
    if (revisarPrimeiro) {
      const revisao = abertas.filter((t) => t.status === "revisao");
      if (revisao.length) lista.push({ chave: "revisao", titulo: "Esperando você revisar", tom: "text-trigo-300", itens: revisao, comResponsavel: true });
      resto = abertas.filter((t) => t.status !== "revisao");
    }
    if (agrupar === "prazo") {
      const m = new Map<string, Tarefa[]>();
      for (const t of resto) m.set(grupoDe(t), [...(m.get(grupoDe(t)) ?? []), t]);
      for (const g of ORDEM_GRUPOS) {
        const itens = m.get(g);
        if (itens) lista.push({ chave: g, titulo: g, tom: g === "Atrasadas" ? "text-rose-300" : g === "Hoje" ? "text-trigo-300" : "text-folha-900/55", itens, comResponsavel: mostrarResponsavel });
      }
    } else {
      const m = new Map<string, { nome: string; itens: Tarefa[] }>();
      for (const t of resto) {
        const k = t.responsavel_id ?? "";
        const g = m.get(k) ?? { nome: t.responsavel_nome ?? "Sem responsável", itens: [] };
        g.itens.push(t);
        m.set(k, g);
      }
      const atrasadas = (itens: Tarefa[]) => itens.filter((t) => t.prazo && diasAte(t.prazo) < 0).length;
      [...m.entries()]
        .sort(([ka, a], [kb, b]) => (ka === "" ? -1 : kb === "" ? 1 : atrasadas(b.itens) - atrasadas(a.itens) || a.nome.localeCompare(b.nome)))
        .forEach(([k, g]) => {
          const n = atrasadas(g.itens);
          lista.push({ chave: "p" + k, titulo: g.nome, tom: k === "" ? "text-trigo-300" : "text-folha-900/75", extra: n ? `${n} atrasada${n > 1 ? "s" : ""}` : undefined, itens: g.itens, comResponsavel: false });
        });
    }
    return { grupos: lista, concluidas };
  }, [tarefas, agrupar, revisarPrimeiro, mostrarResponsavel]);

  return (
    <div className="space-y-5">
      {grupos.length === 0 && concluidas.length > 0 && <p className="text-sm text-folha-900/55">Nada em aberto aqui.</p>}
      {grupos.map((g) => (
        <section key={g.chave}>
          <h3 className={`mb-2 flex items-baseline gap-2 text-xs font-bold uppercase tracking-wide ${g.tom}`}>
            {g.titulo} <span className="font-normal text-folha-900/40">{g.itens.length}</span>
            {g.extra && <span className="font-semibold normal-case tracking-normal text-rose-300">· {g.extra}</span>}
          </h3>
          <div className="cartao divide-y divide-white/5">
            {g.itens.map((t) => <LinhaTarefa key={t.id} t={t} aoAbrir={aoAbrir} mostrarResponsavel={g.comResponsavel} />)}
          </div>
        </section>
      ))}
      {concluidas.length > 0 && (
        <section>
          <button onClick={() => setVerConcluidas(!verConcluidas)} className="mb-2 flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-folha-900/45 hover:text-folha-900/75">
            <ChevronRight size={14} className={`transition ${verConcluidas ? "rotate-90" : ""}`} />
            Concluídas nos últimos 30 dias <span className="font-normal">{concluidas.length}</span>
          </button>
          {verConcluidas && (
            <div className="cartao divide-y divide-white/5">
              {concluidas.map((t) => <LinhaTarefa key={t.id} t={t} aoAbrir={aoAbrir} mostrarResponsavel={mostrarResponsavel} />)}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function LinhaTarefa({ t, aoAbrir, mostrarResponsavel }: { t: Tarefa; aoAbrir: (id: string) => void; mostrarResponsavel: boolean }) {
  const qc = useQueryClient();
  const aberta = t.status !== "feito" && t.status !== "cancelada";
  const concluir = useMutation({
    mutationFn: () => api(`/os/tarefas/${t.id}`, { metodo: "PATCH", corpo: { status: aberta ? "feito" : "a_fazer" } }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["os"] }),
  });
  const p = prazoTexto(t.prazo, aberta);
  return (
    <div className="flex items-center gap-3 px-3 py-2.5 hover:bg-white/[0.03]">
      <button
        onClick={() => concluir.mutate()}
        disabled={concluir.isPending}
        aria-label={aberta ? "Marcar como feita" : "Reabrir"}
        className={`grid h-5 w-5 shrink-0 place-items-center rounded-md ring-1 transition ${aberta ? "ring-white/25 hover:bg-broto-500/20 hover:ring-broto-400" : "bg-broto-500 text-noite-950 ring-broto-500"}`}
      >
        {(!aberta || concluir.isPending) && <Check size={13} strokeWidth={3} />}
      </button>
      <button onClick={() => aoAbrir(t.id)} className="min-w-0 flex-1 text-left">
        <div className={`truncate text-sm font-semibold ${aberta ? "" : "text-folha-900/45 line-through"}`}>{t.titulo}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-folha-900/55">
          {t.status !== "a_fazer" && aberta && <span className={t.status === "revisao" ? "text-trigo-300" : "text-sky-300"}>{ROTULO_STATUS[t.status]}</span>}
          {t.prioridade !== "media" && <span className={COR_PRIORIDADE[t.prioridade]}>{ROTULO_PRIORIDADE[t.prioridade]}</span>}
          {t.projeto_nome && <span className="flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${COR_PROJETO[t.projeto_cor ?? "broto"]}`} />{t.projeto_nome}</span>}
          {t.conta_nome && <span>{t.conta_nome}</span>}
          {t.itens_total > 0 && <span className="flex items-center gap-1"><CheckSquare size={12} />{t.itens_feitos}/{t.itens_total}</span>}
          {t.comentarios > 0 && <span className="flex items-center gap-1"><MessageSquare size={12} />{t.comentarios}</span>}
          {t.anexos > 0 && <span className="flex items-center gap-1"><Paperclip size={12} />{t.anexos}</span>}
          {t.recorrencia && <span className="flex items-center gap-1"><Repeat size={12} />{ROTULO_RECORRENCIA[t.recorrencia]}</span>}
          {t.etiquetas.map((e) => <span key={e} className="rounded bg-white/5 px-1.5">#{e}</span>)}
        </div>
      </button>
      <div className="hidden shrink-0 text-right text-xs sm:block">
        {p && <div className={`flex items-center justify-end gap-1 ${p.tom}`}><CalendarDays size={12} />{p.texto}</div>}
        {mostrarResponsavel && <div className="text-folha-900/50">{t.responsavel_nome ?? "sem responsável"}</div>}
      </div>
      {p && <div className={`text-xs sm:hidden ${p.tom}`}>{p.texto}</div>}
      <ChevronRight size={16} className="hidden shrink-0 text-folha-900/30 sm:block" />
    </div>
  );
}

// ------------------------------------------------------------------ quadro por status
function QuadroTarefas({ tarefas, aoAbrir }: { tarefas: Tarefa[]; aoAbrir: (id: string) => void }) {
  const qc = useQueryClient();
  const [arrastando, setArrastando] = useState<string | null>(null);
  const mover = useMutation({
    mutationFn: ({ id, status }: { id: string; status: StatusTarefa }) => api(`/os/tarefas/${id}`, { metodo: "PATCH", corpo: { status } }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["os"] }),
  });
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0">
      <div className="grid min-w-[760px] grid-cols-4 gap-3">
        {STATUS_QUADRO.map((s) => {
          const itens = tarefas.filter((t) => t.status === s);
          return (
            <div
              key={s}
              className={`flex min-h-[260px] flex-col rounded-2xl border p-2 ${arrastando ? "border-broto-400/30 bg-broto-500/[0.04]" : "border-white/10 bg-white/[0.03]"}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const id = e.dataTransfer.getData("text/plain");
                const t = tarefas.find((x) => x.id === id);
                if (t && t.status !== s) mover.mutate({ id, status: s });
                setArrastando(null);
              }}
            >
              <div className="mb-2 px-1.5 pt-1 text-sm font-bold">{ROTULO_STATUS[s]} <span className="font-normal text-folha-900/50">{itens.length}</span></div>
              <div className="flex flex-col gap-2">
                {itens.map((t) => {
                  const p = prazoTexto(t.prazo, s !== "feito");
                  return (
                    <button
                      key={t.id}
                      draggable
                      onDragStart={(e) => { e.dataTransfer.setData("text/plain", t.id); setArrastando(t.id); }}
                      onDragEnd={() => setArrastando(null)}
                      onClick={() => aoAbrir(t.id)}
                      className={`rounded-xl border border-white/10 bg-noite-900/80 p-3 text-left hover:border-broto-400/40 ${arrastando === t.id ? "opacity-40" : ""}`}
                    >
                      <div className="text-sm font-semibold leading-snug">{t.titulo}</div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-folha-900/50">
                        <span>{t.responsavel_nome ?? "sem responsável"}</span>
                        {p && <span className={p.tom}>{p.texto}</span>}
                      </div>
                      {t.prioridade !== "media" && <div className={`mt-1 text-[11px] ${COR_PRIORIDADE[t.prioridade]}`}>{ROTULO_PRIORIDADE[t.prioridade]}</div>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ detalhe
export function DetalheTarefa({ id, aoFechar }: { id: string; aoFechar: () => void }) {
  const qc = useQueryClient();
  const responsaveis = useResponsaveis();
  const projetos = useProjetosAtivos();
  const chave = ["os", "tarefa", id];
  const tarefa = useQuery({ queryKey: chave, queryFn: () => api<TarefaDetalhe>(`/os/tarefas/${id}`) });
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [novoItem, setNovoItem] = useState("");
  useEffect(() => {
    if (tarefa.data) {
      setTitulo(tarefa.data.titulo);
      setDescricao(tarefa.data.descricao ?? "");
    }
  }, [tarefa.data?.id, tarefa.data?.atualizado_em]);

  const atualizar = () => qc.invalidateQueries({ queryKey: ["os"] });
  const salvar = useMutation({
    mutationFn: (corpo: Record<string, unknown>) => api<TarefaDetalhe>(`/os/tarefas/${id}`, { metodo: "PATCH", corpo }),
    onSuccess: (t) => { qc.setQueryData(chave, t); atualizar(); },
  });
  const item = useMutation({
    mutationFn: ({ metodo, alvo, corpo }: { metodo: string; alvo: string; corpo?: unknown }) => api(alvo, { metodo, corpo }),
    onSuccess: () => { setNovoItem(""); atualizar(); },
  });
  const excluir = useMutation({
    mutationFn: () => api(`/os/tarefas/${id}`, { metodo: "DELETE" }),
    onSuccess: () => { atualizar(); aoFechar(); },
  });

  if (tarefa.isLoading) return <Gaveta titulo="Tarefa" aoFechar={aoFechar}><Carregando /></Gaveta>;
  if (tarefa.error || !tarefa.data) return <Gaveta titulo="Tarefa" aoFechar={aoFechar}><Erro erro={tarefa.error} /></Gaveta>;
  const t = tarefa.data;
  const ed = t.pode_editar;
  const muda = (corpo: Record<string, unknown>) => salvar.mutate(corpo);

  return (
    <Gaveta
      titulo={<span className="text-base font-semibold text-folha-900/60">Tarefa</span>}
      sub={`Criada por ${t.criado_por_nome ?? "—"} em ${dataHora(t.criado_em)}`}
      aoFechar={aoFechar}
    >
      <div className="space-y-5">
        <textarea
          className="w-full resize-none bg-transparent text-xl font-extrabold outline-none focus:rounded-lg focus:ring-1 focus:ring-white/15"
          rows={2}
          value={titulo}
          disabled={!ed}
          maxLength={200}
          onChange={(e) => setTitulo(e.target.value)}
          onBlur={() => titulo.trim().length >= 2 && titulo !== t.titulo && muda({ titulo })}
        />

        <div className="flex flex-wrap gap-1">
          {STATUS.map((s) => (
            <button
              key={s}
              disabled={!ed || salvar.isPending}
              onClick={() => s !== t.status && muda({ status: s })}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ring-1 ${t.status === s ? "bg-broto-500/25 text-broto-100 ring-broto-400/50" : "text-folha-900/60 ring-white/10 hover:text-folha-950"}`}
            >
              {ROTULO_STATUS[s]}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="rotulo">Responsável</label>
            <select className="campo" disabled={!ed} value={t.responsavel_id ?? ""} onChange={(e) => muda({ responsavel_id: e.target.value || null })}>
              <option value="">Sem responsável</option>
              {(responsaveis.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
            </select>
          </div>
          <div><label className="rotulo">Prazo</label>
            <input type="date" className="campo" disabled={!ed} value={t.prazo ?? ""} onChange={(e) => muda({ prazo: e.target.value || null })} />
          </div>
          <div><label className="rotulo">Prioridade</label>
            <select className="campo" disabled={!ed} value={t.prioridade} onChange={(e) => muda({ prioridade: e.target.value })}>
              {PRIORIDADES.map((p) => <option key={p} value={p}>{ROTULO_PRIORIDADE[p]}</option>)}
            </select>
          </div>
          <div><label className="rotulo">Repetir</label>
            <select className="campo" disabled={!ed} value={t.recorrencia ?? ""} onChange={(e) => muda({ recorrencia: (e.target.value || null) as Recorrencia | null })}>
              <option value="">Não repete</option>
              {(Object.keys(ROTULO_RECORRENCIA) as Recorrencia[]).map((r) => <option key={r} value={r}>{ROTULO_RECORRENCIA[r]}</option>)}
            </select>
          </div>
          {(projetos.data ?? []).length > 0 && (
            <div><label className="rotulo">Projeto</label>
              <select className="campo" disabled={!ed} value={t.projeto_id ?? ""} onChange={(e) => muda({ projeto_id: e.target.value || null })}>
                <option value="">Sem projeto</option>
                {(projetos.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </div>
          )}
          {t.conta_id && (
            <div><span className="rotulo">Cliente</span>
              <Link to={`/clientes/${t.conta_id}`} className="block py-2 text-sm font-semibold text-broto-300 hover:underline">{t.conta_nome}</Link>
            </div>
          )}
        </div>
        {t.recorrencia && <p className="-mt-2 text-xs text-folha-900/55">Ao marcar como feita, a próxima é criada sozinha com o checklist zerado.</p>}

        <div>
          <label className="rotulo">Descrição</label>
          <textarea
            className="campo min-h-[90px]"
            placeholder="Detalhes, links, o que precisa ser entregue…"
            disabled={!ed}
            value={descricao}
            maxLength={10000}
            onChange={(e) => setDescricao(e.target.value)}
            onBlur={() => descricao !== (t.descricao ?? "") && muda({ descricao: descricao || null })}
          />
        </div>

        <div>
          <span className="rotulo">Checklist {t.itens.length > 0 && <span className="font-normal normal-case text-folha-900/50">· {t.itens.filter((i) => i.feito).length}/{t.itens.length}</span>}</span>
          <ul className="space-y-1">
            {t.itens.map((i) => (
              <li key={i.id} className="group flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-white/[0.03]">
                <input type="checkbox" className="h-4 w-4 accent-broto-500" disabled={!ed} checked={i.feito} onChange={() => item.mutate({ metodo: "PATCH", alvo: `/os/itens/${i.id}`, corpo: { feito: !i.feito } })} />
                <span className={`flex-1 text-sm ${i.feito ? "text-folha-900/45 line-through" : ""}`}>{i.texto}</span>
                {ed && <button className="opacity-0 group-hover:opacity-100 text-folha-900/40 hover:text-rose-300" aria-label="Remover item" onClick={() => item.mutate({ metodo: "DELETE", alvo: `/os/itens/${i.id}` })}><Trash2 size={14} /></button>}
              </li>
            ))}
          </ul>
          {ed && (
            <form className="mt-1 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (novoItem.trim()) item.mutate({ metodo: "POST", alvo: `/os/tarefas/${id}/itens`, corpo: { texto: novoItem } }); }}>
              <input className="campo !py-1.5 text-sm" placeholder="Adicionar item…" maxLength={300} value={novoItem} onChange={(e) => setNovoItem(e.target.value)} />
              <button className="btn-secundario !py-1.5" disabled={!novoItem.trim()}><Plus size={14} /></button>
            </form>
          )}
        </div>

        <AnexosTarefa tarefaId={id} editar={ed} podeEntregar={ed && (t.status === "a_fazer" || t.status === "fazendo")} />

        {(salvar.error || item.error) && <Erro erro={salvar.error ?? item.error} />}

        <div>
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-folha-900/60">Comentários e histórico</h3>
          <Comentarios tarefaId={id} />
        </div>

        {ed && (
          <div className="flex justify-between border-t border-white/5 pt-3 text-xs">
            <span className="text-folha-900/45">{t.status === "feito" && t.concluida_em ? `Concluída em ${dataHora(t.concluida_em)}` : ""}</span>
            <button className="text-folha-900/50 hover:text-rose-300" onClick={() => { if (confirm("Excluir esta tarefa?")) excluir.mutate(); }}>Excluir tarefa</button>
          </div>
        )}
      </div>
    </Gaveta>
  );
}

function Comentarios({ tarefaId }: { tarefaId: string }) {
  const qc = useQueryClient();
  const chave = ["os", "historico", "tarefa", tarefaId];
  const lista = useQuery({ queryKey: chave, queryFn: () => api<RegistroHistorico[]>(`/os/historico/tarefa/${tarefaId}`) });
  const [texto, setTexto] = useState("");
  const mencoes = useMencoes();
  const time = useResponsaveis();
  const enviar = useMutation({
    mutationFn: () => api(`/os/tarefas/${tarefaId}/comentarios`, { metodo: "POST", corpo: { texto, mencionados: mencoes.ids(texto) } }),
    onSuccess: () => { setTexto(""); mencoes.limpar(); qc.invalidateQueries({ queryKey: chave }); qc.invalidateQueries({ queryKey: ["os", "tarefas"] }); },
  });
  return (
    <div className="space-y-3">
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) enviar.mutate(); }}>
        <CampoComMencao className="min-h-[60px]" placeholder="Escreva um comentário… use @ para chamar alguém do time." valor={texto} aoMudar={setTexto} aoMarcar={mencoes.marcar} />
        {enviar.error && <Erro erro={enviar.error} />}
        <div className="flex justify-end"><button className="btn-primario !py-1.5" disabled={enviar.isPending || !texto.trim()}>Comentar</button></div>
      </form>
      {lista.isLoading ? <Carregando /> : (
        <ol className="space-y-3">
          {(lista.data ?? []).map((h) => h.tipo === "nota" ? (
            <li key={h.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
              <div className="mb-1 flex items-center justify-between gap-2 text-xs text-folha-900/55">
                <span><b className="text-folha-950">{h.autor_nome}</b> · {dataHora(h.criado_em)}</span>
                <ExcluirRegistro registro={h} chave={chave} aoExcluir={() => qc.invalidateQueries({ queryKey: ["os", "tarefas"] })} />
              </div>
              {h.excluido_em ? <RegistroExcluido registro={h} /> : (
                <div className="whitespace-pre-wrap"><TextoComMencoes texto={h.texto} nomes={(time.data ?? []).map((p) => p.nome)} /></div>
              )}
            </li>
          ) : (
            <li key={h.id} className="flex gap-2 px-1 text-xs text-folha-900/50">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-white/20" />
              <span>{h.texto} <span className="text-folha-900/35">· {dataHora(h.criado_em)}</span></span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Tarefas ligadas a um cliente (na ficha da conta). */
export function TarefasDaConta({ contaId }: { contaId: string }) {
  const { pode } = useSessaoOs();
  const { aberta, abrir } = useTarefaAberta();
  const tarefas = useQuery({
    queryKey: ["os", "tarefas", "conta", contaId],
    queryFn: () => api<Tarefa[]>("/os/tarefas", { params: { escopo: "todas", conta_id: contaId } }),
    enabled: pode("projetos"),
  });
  if (!pode("projetos")) return null;
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-bold uppercase tracking-wide text-folha-900/60">Tarefas deste cliente</h3>
      <NovaTarefaRapida contaId={contaId} />
      {tarefas.isLoading ? <Carregando /> : (tarefas.data ?? []).length > 0 && (
        <ListaTarefas tarefas={tarefas.data ?? []} aoAbrir={abrir} />
      )}
      {aberta && <DetalheTarefa id={aberta} aoFechar={() => abrir(null)} />}
    </div>
  );
}
