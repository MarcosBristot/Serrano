/** Início do OS. Os indicadores entram junto com cada módulo (fases 1 a 5). */
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Briefcase, CalendarClock, CheckSquare, Send, Trophy, UserPlus, Users } from "lucide-react";
import { Link } from "react-router-dom";

import { Cabecalho, Kpi, Selo } from "../../componentes/ui";
import { api } from "../../lib/api";
import { MODULOS } from "../modulos";
import { useSessaoOs } from "../sessao";
import type { ResumoTarefas } from "../tarefas";
import { ROTULO_NIVEL } from "../tipos";

function saudacao(agora = new Date()) {
  const h = agora.getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

interface Resumo {
  leads?: number; em_negociacao?: number; clientes?: number; oportunidades_abertas?: number;
  ganhas_no_mes?: number; sem_responsavel?: number; atrasadas?: number;
}

function MinhasTarefas() {
  const resumo = useQuery({ queryKey: ["os", "tarefas-resumo"], queryFn: () => api<ResumoTarefas>("/os/tarefas-resumo") });
  const r = resumo.data;
  if (!r) return null;
  return (
    <div className="mb-6 space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-bold uppercase tracking-wide text-folha-900/60">Tarefas</h2>
        <Link to="/tarefas" className="flex items-center gap-1 text-sm font-semibold text-broto-300 hover:underline">Ver todas <ArrowRight size={14} /></Link>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="Comigo" valor={String(r.minhas_abertas)} icone={CheckSquare} />
        <Kpi rotulo="Vencem hoje" valor={String(r.minhas_hoje)} icone={CalendarClock} tom="trigo" />
        <Kpi rotulo="Minhas atrasadas" valor={String(r.minhas_atrasadas)} icone={AlertTriangle} tom={r.minhas_atrasadas ? "rosa" : "folha"} />
        <Kpi rotulo="Pedi ao time" valor={String(r.delegadas_abertas)} detalhe="ainda abertas" icone={Send} tom="ceu" />
      </div>
      {r.por_pessoa && r.por_pessoa.length > 1 && (
        <div className="cartao overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-folha-900/50">
              <tr><th className="px-4 py-2">Time</th><th className="px-4 py-2 text-right">Abertas</th><th className="px-4 py-2 text-right">Atrasadas</th><th className="px-4 py-2 text-right">Feitas (7 dias)</th></tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {r.por_pessoa.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2 font-semibold">{p.nome}</td>
                  <td className="px-4 py-2 text-right">{p.abertas}</td>
                  <td className={`px-4 py-2 text-right ${p.atrasadas ? "font-bold text-rose-300" : "text-folha-900/50"}`}>{p.atrasadas}</td>
                  <td className="px-4 py-2 text-right text-broto-300">{p.feitas_7d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Indicadores() {
  const resumo = useQuery({ queryKey: ["os", "resumo"], queryFn: () => api<Resumo>("/os/resumo") });
  const r = resumo.data;
  if (!r || r.clientes === undefined) return null;
  const pendencias = [
    r.sem_responsavel ? { texto: `${r.sem_responsavel} lead(s) novo(s) sem responsável`, para: "/comercial" } : null,
    r.atrasadas ? { texto: `${r.atrasadas} oportunidade(s) com previsão de fechamento vencida`, para: "/comercial" } : null,
  ].filter((p): p is { texto: string; para: string } => p !== null);
  return (
    <div className="mb-6 space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="Clientes" valor={String(r.clientes)} icone={Users} />
        <Kpi rotulo="Leads" valor={String(r.leads)} detalhe={`${r.em_negociacao} em negociação`} icone={UserPlus} tom="ceu" />
        <Kpi rotulo="Oportunidades abertas" valor={String(r.oportunidades_abertas)} icone={Briefcase} tom="trigo" />
        <Kpi rotulo="Ganhas no mês" valor={String(r.ganhas_no_mes)} icone={Trophy} />
      </div>
      {pendencias.map((p) => (
        <Link key={p.texto} to={p.para} className="flex items-center gap-2 rounded-xl border border-trigo-400/25 bg-trigo-400/10 px-4 py-2.5 text-sm text-trigo-200 hover:border-trigo-400/50">
          <AlertTriangle size={16} /> {p.texto} <ArrowRight size={14} className="ml-auto" />
        </Link>
      ))}
    </div>
  );
}

export default function Inicio() {
  const { eu, pode } = useSessaoOs();
  const primeiroNome = eu?.nome.split(" ")[0];
  const meus = MODULOS.filter((m) => m.modulo !== "inicio" && pode(m.modulo));
  return (
    <>
      <Cabecalho
        titulo={`${saudacao()}, ${primeiroNome}`}
        sub="A operação da Serrano num lugar só: comercial, clientes, implantação, assinaturas e financeiro."
      />
      <MinhasTarefas />
      <Indicadores />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {meus.map(({ modulo, rotulo, descricao, icone: Icone, para, pronto, fase }) => {
          const nivel = eu?.permissoes[modulo] ?? "nenhum";
          const conteudo = (
            <>
              <div className="flex items-start justify-between gap-3">
                <span className={`rounded-xl p-2.5 ring-1 ${pronto ? "bg-broto-500/15 text-broto-300 ring-broto-400/25" : "bg-white/5 text-folha-900/50 ring-white/10"}`}>
                  <Icone size={20} />
                </span>
                {pronto ? <Selo tom="ok">{ROTULO_NIVEL[nivel]}</Selo> : <Selo>Fase {fase}</Selo>}
              </div>
              <h2 className="mt-4 text-lg font-bold">{rotulo}</h2>
              <p className="mt-1 text-sm text-folha-900/60">{descricao}</p>
              {pronto && (
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-broto-300">
                  Abrir <ArrowRight size={15} />
                </span>
              )}
            </>
          );
          return pronto ? (
            <Link key={modulo} to={para} className="cartao block p-5 transition hover:border-broto-400/40">{conteudo}</Link>
          ) : (
            <div key={modulo} className="cartao p-5 opacity-70">{conteudo}</div>
          );
        })}
      </div>
    </>
  );
}
