/** Início do OS: o dia de cada pessoa (tarefas, reuniões) e o que pede atenção no time. */
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle, ArrowRight, CalendarPlus, CheckCircle2, Clock, FilePlus2, MapPin, Plus, Receipt, Search, type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { Carregando } from "../../componentes/ui";
import { api } from "../../lib/api";
import { abrirBusca } from "../Busca";
import type { ListaDocumentos } from "../documentos";
import type { ResumoFin } from "../financeiro";
import { brl } from "../financeiro";
import { useSessaoOs } from "../sessao";
import {
  ROTULO_ENTIDADE, horaCurta, isoHoje, linkDaEntidade, type Atividade, type Reuniao, type ResumoTarefas, type Tarefa,
} from "../tarefas";
import { DetalheTarefa, ListaTarefas, useTarefaAberta } from "./Tarefas";

function saudacao(agora = new Date()) {
  const h = agora.getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

interface ResumoCrm {
  leads?: number; em_negociacao?: number; clientes?: number; oportunidades_abertas?: number;
  ganhas_no_mes?: number; sem_responsavel?: number; atrasadas?: number;
}

function Bloco({ titulo, link, rotuloLink = "Ver tudo", children, className = "" }: { titulo: string; link?: string; rotuloLink?: string; children: ReactNode; className?: string }) {
  return (
    <section className={className}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wide text-folha-900/60">{titulo}</h2>
        {link && <Link to={link} className="flex items-center gap-1 text-sm font-semibold text-broto-300 hover:underline">{rotuloLink} <ArrowRight size={14} /></Link>}
      </div>
      {children}
    </section>
  );
}

function Numero({ rotulo, valor, tom = "", para }: { rotulo: string; valor: number | string; tom?: string; para: string }) {
  return (
    <Link to={para} className="cartao block px-4 py-3 transition hover:border-white/20">
      <div className={`font-display text-2xl font-extrabold ${tom}`}>{valor}</div>
      <div className="text-xs font-semibold text-folha-900/55">{rotulo}</div>
    </Link>
  );
}

function Atalho({ para, icone: Icone, children }: { para: string; icone: LucideIcon; children: ReactNode }) {
  return (
    <Link to={para} className="btn-secundario !py-2 text-sm"><Icone size={15} /> {children}</Link>
  );
}

// ---------------------------------------------------------------- blocos
function MinhasTarefas() {
  const { aberta, abrir } = useTarefaAberta();
  const tarefas = useQuery({
    queryKey: ["os", "tarefas", "inicio"],
    queryFn: () => api<Tarefa[]>("/os/tarefas", { params: { escopo: "minhas", abertas: true } }),
  });
  const limite = isoHoje(7);
  const proximas = (tarefas.data ?? [])
    .filter((t) => t.prazo && t.prazo <= limite)
    .sort((a, b) => (a.prazo ?? "").localeCompare(b.prazo ?? ""))
    .slice(0, 8);
  const semPrazo = (tarefas.data ?? []).filter((t) => !t.prazo).length;
  return (
    <Bloco titulo="Minhas próximas tarefas" link="/tarefas">
      {tarefas.isLoading ? <Carregando /> : proximas.length === 0 ? (
        <div className="cartao flex items-center gap-3 p-5 text-sm text-folha-900/65">
          <CheckCircle2 className="shrink-0 text-broto-400" size={22} />
          <span>
            Nada vencendo nos próximos 7 dias.
            {semPrazo > 0 && <> Você tem {semPrazo} tarefa(s) sem prazo — <Link className="font-semibold text-broto-300 hover:underline" to="/tarefas">ver</Link>.</>}
          </span>
        </div>
      ) : (
        <ListaTarefas tarefas={proximas} aoAbrir={abrir} mostrarResponsavel={false} />
      )}
      {aberta && <DetalheTarefa id={aberta} aoFechar={() => abrir(null)} />}
    </Bloco>
  );
}

const diaReuniao = (iso: string) => {
  const d = new Date(iso);
  const hoje = new Date();
  const amanha = new Date(Date.now() + 86_400_000);
  if (d.toDateString() === hoje.toDateString()) return "Hoje";
  if (d.toDateString() === amanha.toDateString()) return "Amanhã";
  return d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "");
};

function ProximasReunioes() {
  const reunioes = useQuery({
    queryKey: ["os", "reunioes", "inicio"],
    queryFn: () => api<Reuniao[]>("/os/reunioes", {
      params: { minhas: true, de: new Date(Date.now() - 3_600_000).toISOString(), ate: new Date(Date.now() + 7 * 86_400_000).toISOString() },
    }),
  });
  const itens = [...(reunioes.data ?? [])].sort((a, b) => a.inicio.localeCompare(b.inicio)).slice(0, 4);
  return (
    <Bloco titulo="Minhas reuniões" link="/reunioes">
      {reunioes.isLoading ? <Carregando /> : itens.length === 0 ? (
        <div className="cartao p-4 text-sm text-folha-900/60">
          Nenhuma reunião nos próximos 7 dias. <Link to="/reunioes?nova=1" className="font-semibold text-broto-300 hover:underline">Marcar uma</Link>
        </div>
      ) : (
        <ul className="cartao divide-y divide-white/5">
          {itens.map((r) => (
            <li key={r.id}>
              <Link to={`/reunioes/${r.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-white/[0.03]">
                <span className="w-16 shrink-0 text-center">
                  <span className="block text-[11px] font-bold uppercase text-violet-300">{diaReuniao(r.inicio)}</span>
                  <span className="font-display text-lg font-bold">{horaCurta(r.inicio)}</span>
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{r.titulo}</span>
                  <span className="flex flex-wrap gap-x-2 text-xs text-folha-900/55">
                    <span className="inline-flex items-center gap-1"><Clock size={11} /> {r.duracao_min} min</span>
                    {r.local && <span className="inline-flex min-w-0 items-center gap-1"><MapPin size={11} /> <span className="truncate">{r.local}</span></span>}
                    <span>{r.participantes_nomes.length} pessoa(s)</span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}

interface Alerta { texto: string; para: string; tom: "rosa" | "trigo" }

function Atencao({ resumo }: { resumo: ResumoTarefas | undefined }) {
  const { pode } = useSessaoOs();
  const agora = new Date();
  const crm = useQuery({ queryKey: ["os", "resumo"], queryFn: () => api<ResumoCrm>("/os/resumo"), enabled: pode("comercial") || pode("clientes") });
  const fin = useQuery({
    queryKey: ["os", "financeiro", "resumo", agora.getFullYear(), agora.getMonth() + 1],
    queryFn: () => api<ResumoFin>("/os/financeiro/resumo", { params: { ano: agora.getFullYear(), mes: agora.getMonth() + 1 } }),
    enabled: pode("financeiro"),
  });
  const docs = useQuery({
    queryKey: ["os", "documentos", null, true, ""],
    queryFn: () => api<ListaDocumentos>("/os/documentos", { params: { vencendo: true } }),
    enabled: pode("documentos"),
  });
  const alertas: Alerta[] = [];
  if (resumo?.minhas_atrasadas) alertas.push({ texto: `${resumo.minhas_atrasadas} tarefa(s) sua(s) atrasada(s)`, para: "/tarefas", tom: "rosa" });
  if (resumo?.time_atrasadas) alertas.push({ texto: `${resumo.time_atrasadas} tarefa(s) do time atrasada(s)`, para: "/tarefas", tom: "trigo" });
  if (resumo?.sem_responsavel) alertas.push({ texto: `${resumo.sem_responsavel} tarefa(s) sem responsável`, para: "/tarefas", tom: "trigo" });
  if (crm.data?.sem_responsavel) alertas.push({ texto: `${crm.data.sem_responsavel} lead(s) novo(s) sem responsável`, para: "/comercial", tom: "trigo" });
  if (crm.data?.atrasadas) alertas.push({ texto: `${crm.data.atrasadas} oportunidade(s) com fechamento previsto vencido`, para: "/comercial", tom: "trigo" });
  const at = fin.data?.atrasados;
  if (at?.pagar_qtd) alertas.push({ texto: `${at.pagar_qtd} conta(s) a pagar vencida(s) · ${brl(at.pagar)}`, para: "/financeiro?vencidos=1", tom: "rosa" });
  if (at?.receber_qtd) alertas.push({ texto: `${at.receber_qtd} recebimento(s) atrasado(s) · ${brl(at.receber)}`, para: "/financeiro?vencidos=1", tom: "trigo" });
  const nDocs = docs.data?.itens.length ?? 0;
  if (nDocs) alertas.push({ texto: `${nDocs} documento(s) vencendo ou vencido(s)`, para: "/documentos?vencendo=1", tom: "trigo" });

  return (
    <Bloco titulo="Pede atenção">
      {alertas.length === 0 ? (
        <div className="cartao flex items-center gap-3 p-4 text-sm text-folha-900/65">
          <CheckCircle2 className="shrink-0 text-broto-400" size={20} /> Tudo em dia por aqui.
        </div>
      ) : (
        <div className="space-y-2">
          {alertas.map((a) => (
            <Link
              key={a.texto}
              to={a.para}
              className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm transition ${
                a.tom === "rosa" ? "border-rose-400/25 bg-rose-400/10 text-rose-200 hover:border-rose-400/50" : "border-trigo-400/25 bg-trigo-400/10 text-trigo-200 hover:border-trigo-400/50"
              }`}
            >
              <AlertTriangle size={16} className="shrink-0" /> <span className="flex-1">{a.texto}</span> <ArrowRight size={14} />
            </Link>
          ))}
        </div>
      )}
    </Bloco>
  );
}

function Comercial() {
  const { pode } = useSessaoOs();
  const r = useQuery({ queryKey: ["os", "resumo"], queryFn: () => api<ResumoCrm>("/os/resumo"), enabled: pode("comercial") }).data;
  if (!pode("comercial") || !r || r.clientes === undefined) return null;
  return (
    <Bloco titulo="Comercial" link="/comercial" rotuloLink="Funil">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Numero rotulo="Clientes" valor={r.clientes ?? 0} para="/clientes" />
        <Numero rotulo={`Leads · ${r.em_negociacao ?? 0} em negociação`} valor={r.leads ?? 0} para="/comercial" />
        <Numero rotulo="Oportunidades abertas" valor={r.oportunidades_abertas ?? 0} para="/comercial" />
        <Numero rotulo="Ganhas no mês" valor={r.ganhas_no_mes ?? 0} tom="text-broto-300" para="/comercial" />
      </div>
    </Bloco>
  );
}

interface ResumoSite { visitantes: number; visitantes_hoje: number; visitantes_total: number }

function Site() {
  const { pode } = useSessaoOs();
  const v = useQuery({
    queryKey: ["os", "campanhas", 7],
    queryFn: () => api<ResumoSite>("/os/campanhas", { params: { dias: 7 } }),
    enabled: pode("comercial"),
  }).data;
  if (!v) return null;
  return (
    <Bloco titulo="Pessoas no site" link="/campanhas" rotuloLink="Visitas">
      <div className="grid grid-cols-3 gap-3">
        <Numero rotulo="Hoje" valor={v.visitantes_hoje} para="/campanhas" />
        <Numero rotulo="Últimos 7 dias" valor={v.visitantes} para="/campanhas" />
        <Numero rotulo="Total" valor={v.visitantes_total} para="/campanhas" />
      </div>
    </Bloco>
  );
}

function Time({ resumo }: { resumo: ResumoTarefas | undefined }) {
  const pessoas = resumo?.por_pessoa ?? [];
  if (pessoas.length < 2) return null;
  const max = Math.max(1, ...pessoas.map((p) => p.abertas));
  return (
    <Bloco titulo="Carga do time" link="/tarefas" rotuloLink="Tarefas">
      <div className="cartao overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-folha-900/50">
            <tr><th className="px-4 py-2">Pessoa</th><th className="px-4 py-2">Abertas</th><th className="px-4 py-2 text-right">Atrasadas</th><th className="px-4 py-2 text-right">Feitas em 7 dias</th></tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {pessoas.map((p) => (
              <tr key={p.id}>
                <td className="whitespace-nowrap px-4 py-2 font-semibold">{p.nome}</td>
                <td className="px-4 py-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 text-right tabular-nums">{p.abertas}</span>
                    <span className="hidden h-1.5 w-28 rounded-full bg-white/5 sm:block">
                      <span className="block h-1.5 rounded-full bg-sky-400/70" style={{ width: `${(p.abertas / max) * 100}%` }} />
                    </span>
                  </div>
                </td>
                <td className={`px-4 py-2 text-right tabular-nums ${p.atrasadas ? "font-bold text-rose-300" : "text-folha-900/45"}`}>{p.atrasadas}</td>
                <td className="px-4 py-2 text-right tabular-nums text-broto-300">{p.feitas_7d}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Bloco>
  );
}

function AtividadeRecente() {
  const feed = useQuery({ queryKey: ["os", "atividades", "inicio"], queryFn: () => api<Atividade[]>("/os/atividades", { params: { limite: 8 } }), refetchInterval: 60_000 });
  const itens = feed.data ?? [];
  return (
    <Bloco titulo="Atividade recente" link="/atividades">
      {feed.isLoading ? <Carregando /> : itens.length === 0 ? (
        <div className="cartao p-4 text-sm text-folha-900/60">Ainda sem movimento.</div>
      ) : (
        <ul className="cartao divide-y divide-white/5">
          {itens.map((a) => {
            const link = linkDaEntidade(a.entidade, a.entidade_id);
            const corpo = (
              <>
                <span className="block text-sm text-folha-900/85">{a.texto}</span>
                <span className="text-xs text-folha-900/50">
                  {ROTULO_ENTIDADE[a.entidade] ?? a.entidade}{a.alvo_nome ? ` · ${a.alvo_nome}` : ""} · {new Date(a.criado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                </span>
              </>
            );
            return (
              <li key={a.id}>
                {link ? <Link to={link} className="block px-4 py-2.5 hover:bg-white/[0.03]">{corpo}</Link> : <div className="px-4 py-2.5">{corpo}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </Bloco>
  );
}

// ---------------------------------------------------------------- página
export default function Inicio() {
  const { eu, pode } = useSessaoOs();
  const resumo = useQuery({ queryKey: ["os", "tarefas-resumo"], queryFn: () => api<ResumoTarefas>("/os/tarefas-resumo") }).data;
  const primeiroNome = eu?.nome.split(" ")[0];
  const dataLonga = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const hoje = dataLonga.charAt(0).toUpperCase() + dataLonga.slice(1);
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-folha-900/55">{hoje}</p>
          <h1 className="text-2xl font-extrabold text-folha-950 sm:text-3xl">{saudacao()}, {primeiroNome}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Atalho para="/tarefas" icone={Plus}>Tarefa</Atalho>
          <Atalho para="/reunioes?nova=1" icone={CalendarPlus}>Reunião</Atalho>
          {pode("financeiro", "editar") && <Atalho para="/financeiro?novo=1" icone={Receipt}>Lançamento</Atalho>}
          {pode("documentos", "editar") && <Atalho para="/documentos?enviar=1" icone={FilePlus2}>Documento</Atalho>}
          <button onClick={abrirBusca} className="btn-secundario hidden !py-2 text-sm lg:inline-flex" aria-label="Buscar"><Search size={15} /></button>
        </div>
      </div>

      {resumo && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Numero rotulo="Comigo, abertas" valor={resumo.minhas_abertas} para="/tarefas" />
          <Numero rotulo="Vencem hoje" valor={resumo.minhas_hoje} tom={resumo.minhas_hoje ? "text-trigo-300" : ""} para="/tarefas" />
          <Numero rotulo="Minhas atrasadas" valor={resumo.minhas_atrasadas} tom={resumo.minhas_atrasadas ? "text-rose-300" : ""} para="/tarefas" />
          <Numero rotulo="Pedi ao time, abertas" valor={resumo.delegadas_abertas} para="/tarefas" />
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <MinhasTarefas />
          <Comercial />
          <Site />
          <Time resumo={resumo} />
        </div>
        <div className="min-w-0 space-y-6">
          <Atencao resumo={resumo} />
          <ProximasReunioes />
          <AtividadeRecente />
        </div>
      </div>
    </>
  );
}
