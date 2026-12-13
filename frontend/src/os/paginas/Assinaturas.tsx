/** Assinaturas: o contrato de cada cliente, a receita recorrente e as cobranças no financeiro. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, ArrowRight, CalendarClock, Pause, Play, Plus, Repeat, Search, TrendingUp, Users, X, XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Cabecalho, Carregando, Erro, Kpi, Selo, Vazio } from "../../componentes/ui";
import { api } from "../../lib/api";
import {
  MESES_DO_CICLO, ROTULO_CICLO, ROTULO_STATUS_ASS, SUFIXO_CICLO, TOM_STATUS_ASS,
  type Assinatura, type Ciclo, type DetalheAss, type ResumoAss, type StatusAss,
} from "../assinaturas";
import { LinhaDoTempo } from "../componentes";
import { useResponsaveis } from "../consultas";
import { ROTULO_FORMA, ROTULO_STATUS_LANC, brl, deCentavos, paraCentavos, type Forma } from "../financeiro";
import { useSessaoOs } from "../sessao";

// Mesma cor de receita do Financeiro (validada contra o fundo escuro dos cartões).
const COR = "#6fa82e";
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const hojeIso = () => new Date().toLocaleDateString("sv-SE");
const dataBr = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");

type Filtro = "ativa" | "teste" | "pausada" | "cancelada" | "em_atraso" | "";
const FILTROS: [Filtro, string][] = [
  ["ativa", "Ativas"], ["teste", "Em teste"], ["pausada", "Pausadas"], ["em_atraso", "Em atraso"], ["cancelada", "Canceladas"], ["", "Todas"],
];

export default function Assinaturas() {
  const { pode } = useSessaoOs();
  const editar = pode("assinaturas", "editar");
  const [params, setParams] = useSearchParams();
  const [filtro, setFiltro] = useState<Filtro>("ativa");
  const [busca, setBusca] = useState("");
  const aberta = params.get("a");
  const nova = params.get("nova") === "1" && editar;

  const resumo = useQuery({ queryKey: ["os", "assinaturas", "resumo"], queryFn: () => api<ResumoAss>("/os/assinaturas/resumo") });
  const lista = useQuery({
    queryKey: ["os", "assinaturas", "lista", filtro, busca],
    queryFn: () => api<Assinatura[]>("/os/assinaturas", { params: { status: filtro || undefined, busca: busca.trim() || undefined } }),
  });
  const r = resumo.data;
  const abrir = (id: string) => { setParams({ a: id }); window.scrollTo(0, 0); };
  const fechar = () => setParams({});
  const movimento = r ? [r.teste && `${r.teste} em teste`, r.pausadas && `${r.pausadas} pausada(s)`].filter(Boolean).join(" · ") : "";

  return (
    <>
      <Cabecalho
        titulo="Assinaturas"
        sub="O contrato de cada cliente. As cobranças entram sozinhas no Financeiro 10 dias antes de vencer."
        acoes={editar && <button className="btn-primario" onClick={() => setParams({ nova: "1" })}><Plus size={16} /> Nova assinatura</button>}
      />
      {nova && <FormAssinatura contaInicial={params.get("conta") ?? ""} aoFechar={fechar} aoCriar={abrir} />}
      {aberta && <Detalhe id={aberta} editar={editar} aoFechar={fechar} />}

      {resumo.error ? <Erro erro={resumo.error} /> : (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <Kpi rotulo="Receita recorrente (mês)" valor={r ? brl(r.mrr) : "…"} icone={TrendingUp}
            detalhe={r && `${brl(r.mrr * 12)} por ano`} />
          <Kpi rotulo="Assinaturas ativas" valor={r ? String(r.ativas) : "…"} icone={Users} tom="ceu"
            detalhe={r && (movimento || "Nenhuma em teste ou pausada")} />
          <Kpi rotulo="Novas / canceladas no mês" valor={r ? `${r.novas_mes} / ${r.canceladas_mes}` : "…"} icone={Repeat}
            tom={r && r.canceladas_mes > r.novas_mes ? "rosa" : "folha"}
            detalhe={r && (r.renovar_30d ? `${r.renovar_30d} contrato(s) para renovar em 30 dias` : "Nenhum contrato para renovar")} />
          <Kpi rotulo="Cobranças atrasadas" valor={r ? String(r.em_atraso.qtd) : "…"} icone={AlertTriangle} tom={r?.em_atraso.qtd ? "trigo" : "folha"}
            detalhe={r && (r.em_atraso.qtd
              ? <button className="font-semibold text-trigo-300 hover:underline" onClick={() => setFiltro("em_atraso")}>{brl(r.em_atraso.valor)} a receber</button>
              : "Tudo em dia")} />
        </div>
      )}

      {r && r.historico.some((h) => h.mrr > 0) && (
        <div className="mb-6 grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <GraficoMrr historico={r.historico} />
          <PorPlano planos={r.planos} mrr={r.mrr} />
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex max-w-full shrink-0 gap-1 overflow-x-auto rounded-xl [scrollbar-width:none] border border-white/10 bg-white/5 p-1 [&>*]:shrink-0 [&>*]:whitespace-nowrap">
          {FILTROS.map(([v, t]) => <button key={v} onClick={() => setFiltro(v)} className={`aba ${filtro === v ? "aba-ativa" : ""}`}>{t}</button>)}
        </div>
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-folha-900/40" />
          <input className="campo !pl-9" placeholder="Buscar cliente ou plano" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      </div>

      {lista.isLoading ? <Carregando /> : lista.error ? <Erro erro={lista.error} /> : (lista.data ?? []).length === 0 ? (
        <Vazio
          titulo={filtro === "em_atraso" ? "Nenhuma cobrança atrasada" : "Nenhuma assinatura aqui"}
          texto={filtro === "ativa" && !busca ? "Cadastre o plano de cada cliente: valor, ciclo e início. O OS gera as cobranças e acompanha a receita recorrente." : undefined}
          acao={editar && filtro === "ativa" && !busca
            ? <button className="btn-primario" onClick={() => setParams({ nova: "1" })}><Plus size={16} /> Nova assinatura</button>
            : undefined}
        />
      ) : (
        <Tabela itens={lista.data ?? []} aoAbrir={abrir} selecionada={aberta} />
      )}
    </>
  );
}

// ---------------------------------------------------------------- lista
function Tabela({ itens, aoAbrir, selecionada }: { itens: Assinatura[]; aoAbrir: (id: string) => void; selecionada: string | null }) {
  return (
    <div className="cartao overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-white/10 text-left text-xs uppercase tracking-wide text-folha-900/50">
            <th className="px-4 py-3 font-semibold">Cliente</th>
            <th className="px-4 py-3 font-semibold">Plano</th>
            <th className="px-4 py-3 text-right font-semibold">Valor</th>
            <th className="px-4 py-3 font-semibold">Próxima cobrança</th>
            <th className="px-4 py-3 font-semibold">Situação</th>
          </tr>
        </thead>
        <tbody>
          {itens.map((a) => (
            <tr key={a.id} onClick={() => aoAbrir(a.id)}
              className={`cursor-pointer border-b border-white/5 last:border-0 hover:bg-white/5 ${selecionada === a.id ? "bg-white/5" : ""}`}>
              <td className="px-4 py-3">
                <div className="font-semibold">{a.conta_nome}</div>
                {a.responsavel_nome && <div className="text-xs text-folha-900/50">{a.responsavel_nome}</div>}
              </td>
              <td className="px-4 py-3">{a.plano}{a.maquinas != null && <span className="text-folha-900/50"> · {a.maquinas} máq.</span>}</td>
              <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                {brl(a.valor_centavos)}<span className="text-folha-900/50">{SUFIXO_CICLO[a.ciclo]}</span>
              </td>
              <td className="px-4 py-3 tabular-nums">{a.status === "teste" && a.fim ? `teste até ${dataBr(a.fim)}` : dataBr(a.proxima_cobranca)}</td>
              <td className="px-4 py-3">
                <div className="flex flex-wrap gap-1">
                  <Selo tom={TOM_STATUS_ASS[a.status]}>{ROTULO_STATUS_ASS[a.status]}</Selo>
                  {a.cobrancas_atrasadas > 0 && <Selo tom="alto">{brl(a.valor_atrasado)} atrasado</Selo>}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------- gráficos
function GraficoMrr({ historico }: { historico: ResumoAss["historico"] }) {
  const [foco, setFoco] = useState<number | null>(null);
  const n = historico.length;
  const max = Math.max(1, ...historico.map((h) => h.mrr));
  const L = 560, A = 180, base = 150, topo = 22, coluna = L / n, barra = Math.min(26, coluna - 12);
  const y = (v: number) => base - (v / max) * (base - topo);
  const rotulo = (mes: string) => {
    const [a, m] = mes.split("-");
    return `${MESES[Number(m) - 1]}${m === "01" ? `/${a.slice(2)}` : ""}`;
  };
  const ultimo = historico[n - 1];
  return (
    <div className="cartao p-5">
      <h2 className="mb-3 font-bold">Receita recorrente · 12 meses</h2>
      <div className="relative">
        <svg viewBox={`0 0 ${L} ${A}`} className="w-full" role="img" aria-label="Receita recorrente mensal dos últimos 12 meses">
          {[0.5, 1].map((f) => <line key={f} x1={0} x2={L} y1={y(max * f)} y2={y(max * f)} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 4" />)}
          <line x1={0} x2={L} y1={base} y2={base} stroke="rgba(255,255,255,0.2)" />
          {historico.map((h, i) => {
            const x = coluna * i + (coluna - barra) / 2;
            const alt = Math.max(h.mrr > 0 ? 4 : 0, base - y(h.mrr));
            return (
              <g key={h.mes} onMouseEnter={() => setFoco(i)} onMouseLeave={() => setFoco(null)}>
                <rect x={coluna * i} y={0} width={coluna} height={A} fill={foco === i ? "rgba(255,255,255,0.04)" : "transparent"} />
                {h.mrr > 0 && (
                  <path fill={COR} opacity={i === n - 1 ? 1 : 0.75}
                    d={`M${x},${base} v${-(alt - 4)} q0,-4 4,-4 h${barra - 8} q4,0 4,4 v${alt - 4} z`} />
                )}
                <text x={coluna * i + coluna / 2} y={base + 18} textAnchor="middle" fontSize={11}
                  className={i === n - 1 ? "fill-folha-950 font-semibold" : "fill-folha-900/55"}>{rotulo(h.mes)}</text>
              </g>
            );
          })}
          {ultimo.mrr > 0 && (
            <text x={coluna * (n - 1) + coluna / 2 + barra / 2} y={y(ultimo.mrr) - 7} textAnchor="end" fontSize={11} className="fill-folha-950 font-semibold">
              {brl(ultimo.mrr)}
            </text>
          )}
        </svg>
        {foco !== null && (
          <div className="pointer-events-none absolute top-0 z-10 w-max -translate-x-1/2 rounded-xl border border-white/10 bg-noite-900/95 px-3 py-2 text-xs shadow-lg"
            style={{ left: `${Math.min(90, Math.max(10, ((foco + 0.5) / n) * 100))}%` }}>
            <div className="mb-0.5 font-semibold">{rotulo(historico[foco].mes)}</div>
            <div className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: COR }} />{brl(historico[foco].mrr)} por mês</div>
          </div>
        )}
      </div>
      <p className="mt-2 text-xs text-folha-900/45">Assinaturas ativas no fim de cada mês, com o valor atual de cada uma.</p>
    </div>
  );
}

function PorPlano({ planos, mrr }: { planos: ResumoAss["planos"]; mrr: number }) {
  return (
    <div className="cartao p-5">
      <h2 className="mb-3 font-bold">Por plano</h2>
      {planos.length === 0 ? <p className="text-sm text-folha-900/55">Nenhuma assinatura ativa.</p> : (
        <ul className="space-y-3">
          {planos.map((p) => (
            <li key={p.plano}>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate font-semibold">{p.plano} <span className="font-normal text-folha-900/50">· {p.qtd}</span></span>
                <span className="whitespace-nowrap tabular-nums">{brl(p.mrr)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/5">
                <div className="h-full rounded-full" style={{ width: `${mrr ? Math.max(2, (p.mrr / mrr) * 100) : 0}%`, background: COR }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- detalhe
function Detalhe({ id, editar, aoFechar }: { id: string; editar: boolean; aoFechar: () => void }) {
  const qc = useQueryClient();
  const { pode } = useSessaoOs();
  const det = useQuery({ queryKey: ["os", "assinaturas", "detalhe", id], queryFn: () => api<DetalheAss>(`/os/assinaturas/${id}`) });
  const [editando, setEditando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const mudar = useMutation({
    mutationFn: (corpo: Record<string, unknown>) => api(`/os/assinaturas/${id}`, { metodo: "PATCH", corpo }),
    onSuccess: () => { setCancelando(false); qc.invalidateQueries({ queryKey: ["os"] }); },
  });

  if (det.isLoading) return <div className="cartao mb-5 p-5"><Carregando /></div>;
  if (det.error || !det.data) return <div className="mb-5"><Erro erro={det.error} /></div>;
  const a = det.data;
  if (editando) return <FormAssinatura assinatura={a} aoFechar={() => setEditando(false)} />;
  const mensal = Math.round(a.valor_centavos / MESES_DO_CICLO[a.ciclo]);

  return (
    <div className="cartao mb-6 p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Selo tom={TOM_STATUS_ASS[a.status]}>{ROTULO_STATUS_ASS[a.status]}</Selo>
            {a.cobrancas_atrasadas > 0 && <Selo tom="alto">{brl(a.valor_atrasado)} atrasado</Selo>}
          </div>
          <h2 className="font-display text-xl font-bold">
            {pode("clientes") ? <Link to={`/clientes/${a.conta_id}`} className="hover:underline">{a.conta_nome}</Link> : a.conta_nome}
          </h2>
          <p className="text-sm text-folha-900/60">
            {a.plano} · {brl(a.valor_centavos)}{SUFIXO_CICLO[a.ciclo]}{a.ciclo !== "mensal" && ` (${brl(mensal)}/mês)`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editar && a.status !== "cancelada" && <button className="btn-secundario" onClick={() => setEditando(true)}>Editar</button>}
          {editar && a.status === "teste" && (
            <button className="btn-primario" onClick={() => mudar.mutate({ status: "ativa", fim: null })}><Play size={15} /> Virou cliente</button>
          )}
          {editar && a.status === "ativa" && (
            <button className="btn-secundario" onClick={() => mudar.mutate({ status: "pausada" })}><Pause size={15} /> Pausar</button>
          )}
          {editar && (a.status === "pausada" || a.status === "cancelada") && (
            <button className="btn-primario" onClick={() => mudar.mutate({ status: "ativa" })}><Play size={15} /> Reativar</button>
          )}
          {editar && a.status !== "cancelada" && !cancelando && (
            <button className="btn-secundario hover:!text-rose-300" onClick={() => setCancelando(true)}><XCircle size={15} /> Cancelar</button>
          )}
          <button onClick={aoFechar} aria-label="Fechar" className="ml-1 text-folha-900/60 hover:text-folha-950"><X size={18} /></button>
        </div>
      </div>

      {cancelando && (
        <form className="mb-4 flex flex-wrap items-end gap-2 rounded-xl border border-rose-400/25 bg-rose-400/5 p-3"
          onSubmit={(e) => { e.preventDefault(); mudar.mutate({ status: "cancelada", motivo_cancelamento: motivo.trim() || null }); }}>
          <div className="min-w-[220px] flex-1">
            <label className="rotulo">Por que cancelou?</label>
            <input className="campo" autoFocus maxLength={500} placeholder="Ex.: preço, vendeu a fazenda, trocou de sistema" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </div>
          <button className="btn-primario !bg-rose-500 hover:!bg-rose-400" disabled={mudar.isPending}>Cancelar assinatura</button>
          <button type="button" className="btn-secundario" onClick={() => setCancelando(false)}>Voltar</button>
          <p className="w-full text-xs text-folha-900/55">As próximas cobranças deixam de ser geradas. As já lançadas continuam no Financeiro.</p>
        </form>
      )}
      {mudar.error && <div className="mb-4"><Erro erro={mudar.error} /></div>}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
            <Dado rotulo="Ciclo" valor={ROTULO_CICLO[a.ciclo]} />
            <Dado rotulo="Início" valor={dataBr(a.inicio)} />
            <Dado rotulo={a.status === "teste" ? "Teste até" : "Fim do contrato"} valor={a.fim ? dataBr(a.fim) : "Sem prazo"} />
            <Dado rotulo="Próxima cobrança" valor={dataBr(a.proxima_cobranca)} />
            <Dado rotulo="Forma de pagamento" valor={a.forma ? ROTULO_FORMA[a.forma] : "—"} />
            <Dado rotulo="Máquinas contratadas" valor={a.maquinas != null ? String(a.maquinas) : "—"} />
            <Dado rotulo="Responsável" valor={a.responsavel_nome ?? "—"} />
            {a.cancelada_em && <Dado rotulo="Cancelada em" valor={dataBr(a.cancelada_em)} />}
            {a.motivo_cancelamento && <Dado rotulo="Motivo" valor={a.motivo_cancelamento} />}
          </dl>
          {a.observacao && <p className="whitespace-pre-wrap rounded-xl bg-white/5 p-3 text-sm text-folha-900/80">{a.observacao}</p>}

          {a.produto && (
            <div className="rounded-xl border border-white/10 p-3 text-sm">
              <div className="mb-1 text-xs font-bold uppercase tracking-wide text-folha-900/50">No app</div>
              <span className="font-semibold">{a.produto.nome}</span>
              <span className="text-folha-900/60"> · {a.produto.maquinas_ativas} máquina(s) ativa(s)</span>
              {a.maquinas != null && a.produto.maquinas_ativas > a.maquinas && <span className="font-semibold text-trigo-300"> · acima do contratado</span>}
            </div>
          )}

          {pode("financeiro") && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-bold uppercase tracking-wide text-folha-900/60">Cobranças</h3>
                <Link to="/financeiro" className="inline-flex items-center gap-1 text-sm font-semibold text-broto-300 hover:underline">Financeiro <ArrowRight size={14} /></Link>
              </div>
              {a.cobrancas.length === 0 ? (
                <p className="text-sm text-folha-900/55">
                  {a.proxima_cobranca ? `A primeira entra no Financeiro 10 dias antes de ${dataBr(a.proxima_cobranca)}.` : "Nenhuma cobrança gerada."}
                </p>
              ) : (
                <ul className="divide-y divide-white/5 rounded-xl border border-white/10">
                  {a.cobrancas.map((c) => {
                    const atrasada = c.status === "pendente" && c.vencimento < hojeIso();
                    return (
                      <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                        <span className="tabular-nums">{dataBr(c.vencimento)}</span>
                        <span className="tabular-nums">{brl(c.valor_centavos)}</span>
                        <Selo tom={c.status === "pago" ? "ok" : atrasada ? "alto" : c.status === "cancelado" ? "neutro" : "atencao"}>
                          {c.status === "pago" ? `Recebido ${dataBr(c.pago_em)}` : atrasada ? "Atrasada" : ROTULO_STATUS_LANC[c.status]}
                        </Selo>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
        <div className="min-w-0">
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-folha-900/60">Histórico</h3>
          <LinhaDoTempo entidade="assinatura" id={a.id} podeRegistrar={editar} />
        </div>
      </div>
    </div>
  );
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-folha-900/50">{rotulo}</dt>
      <dd className="truncate font-semibold" title={valor}>{valor}</dd>
    </div>
  );
}

// ---------------------------------------------------------------- formulário
interface ContaNome { id: string; nome: string }

function FormAssinatura({ assinatura, contaInicial = "", aoFechar, aoCriar }: {
  assinatura?: Assinatura; contaInicial?: string; aoFechar: () => void; aoCriar?: (id: string) => void;
}) {
  const qc = useQueryClient();
  const responsaveis = useResponsaveis();
  const contas = useQuery({ queryKey: ["os", "contas", "nomes"], queryFn: () => api<ContaNome[]>("/os/contas"), enabled: !assinatura });
  const todas = useQuery({ queryKey: ["os", "assinaturas", "lista", "", ""], queryFn: () => api<Assinatura[]>("/os/assinaturas") });
  const sugestoes = useMemo(() => [...new Set(["Básico", ...(todas.data ?? []).map((p) => p.plano)])], [todas.data]);
  const [f, setF] = useState({
    conta_id: assinatura?.conta_id ?? contaInicial,
    plano: assinatura?.plano ?? "",
    valor: assinatura ? deCentavos(assinatura.valor_centavos) : "",
    ciclo: (assinatura?.ciclo ?? "mensal") as Ciclo,
    status: (assinatura?.status ?? "ativa") as StatusAss,
    inicio: assinatura?.inicio ?? hojeIso(),
    fim: assinatura?.fim ?? "",
    proxima_cobranca: assinatura?.proxima_cobranca ?? "",
    maquinas: assinatura?.maquinas != null ? String(assinatura.maquinas) : "",
    forma: (assinatura?.forma ?? "") as Forma | "",
    responsavel_id: assinatura?.responsavel_id ?? "",
    observacao: assinatura?.observacao ?? "",
  });
  const valor = paraCentavos(f.valor);
  const salvar = useMutation({
    mutationFn: () => {
      const corpo = {
        plano: f.plano, valor_centavos: valor, ciclo: f.ciclo, inicio: f.inicio, fim: f.fim || null,
        maquinas: f.maquinas === "" ? null : Number(f.maquinas), forma: f.forma || null,
        responsavel_id: f.responsavel_id || null, observacao: f.observacao || null,
        ...(f.proxima_cobranca ? { proxima_cobranca: f.proxima_cobranca } : {}),
      };
      return assinatura
        ? api<Assinatura>(`/os/assinaturas/${assinatura.id}`, { metodo: "PATCH", corpo })
        : api<Assinatura>("/os/assinaturas", { metodo: "POST", corpo: { ...corpo, conta_id: f.conta_id, status: f.status } });
    },
    onSuccess: (a) => {
      qc.invalidateQueries({ queryKey: ["os"] });
      if (assinatura) aoFechar();
      else aoCriar?.(a.id);
    },
  });
  const campo = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  return (
    <form className="cartao mb-6 space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); if (valor) salvar.mutate(); }}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{assinatura ? `Editar assinatura · ${assinatura.conta_nome}` : "Nova assinatura"}</h2>
        <button type="button" onClick={aoFechar} aria-label="Fechar" className="text-folha-900/60 hover:text-folha-950"><X size={18} /></button>
      </div>
      {!assinatura && (
        <div className="flex max-w-full shrink-0 gap-1 overflow-x-auto rounded-xl [scrollbar-width:none] border border-white/10 bg-white/5 p-1 [&>*]:shrink-0 [&>*]:whitespace-nowrap sm:w-fit">
          {(["ativa", "teste"] as const).map((s) => (
            <button type="button" key={s} onClick={() => setF({ ...f, status: s })} className={`aba ${f.status === s ? "aba-ativa" : ""}`}>
              {s === "ativa" ? "Cliente pagante" : "Período de teste"}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {!assinatura && (
          <div className="sm:col-span-2"><label className="rotulo">Cliente</label>
            <select className="campo" required value={f.conta_id} onChange={campo("conta_id")}>
              <option value="">Escolha o cliente…</option>
              {(contas.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
        )}
        <div><label className="rotulo">Plano</label>
          <input className="campo" required minLength={2} maxLength={80} list="planos-sugeridos" placeholder="Ex.: Básico" value={f.plano} onChange={campo("plano")} />
          <datalist id="planos-sugeridos">{sugestoes.map((p) => <option key={p} value={p} />)}</datalist>
        </div>
        <div><label className="rotulo">Valor (R$)</label>
          <input className="campo tabular-nums" required inputMode="decimal" placeholder="0,00" value={f.valor} onChange={campo("valor")} aria-invalid={f.valor !== "" && !valor} />
        </div>
        <div><label className="rotulo">Ciclo de cobrança</label>
          <select className="campo" value={f.ciclo} onChange={campo("ciclo")}>
            {(Object.keys(ROTULO_CICLO) as Ciclo[]).map((c) => <option key={c} value={c}>{ROTULO_CICLO[c]}</option>)}
          </select>
        </div>
        <div><label className="rotulo">Início</label>
          <input type="date" className="campo" required value={f.inicio} onChange={campo("inicio")} />
        </div>
        <div><label className="rotulo">{f.status === "teste" ? "Teste até" : "Fim do contrato"}</label>
          <input type="date" className="campo" required={f.status === "teste"} min={f.inicio} value={f.fim} onChange={campo("fim")} />
        </div>
        {f.status !== "teste" && (
          <div><label className="rotulo">Próxima cobrança</label>
            <input type="date" className="campo" value={f.proxima_cobranca} onChange={campo("proxima_cobranca")} />
          </div>
        )}
        <div><label className="rotulo">Máquinas contratadas</label>
          <input type="number" min={0} className="campo" value={f.maquinas} onChange={campo("maquinas")} />
        </div>
        <div><label className="rotulo">Forma de pagamento</label>
          <select className="campo" value={f.forma} onChange={campo("forma")}>
            <option value="">—</option>
            {(Object.keys(ROTULO_FORMA) as Forma[]).map((k) => <option key={k} value={k}>{ROTULO_FORMA[k]}</option>)}
          </select>
        </div>
        <div><label className="rotulo">Responsável</label>
          <select className="campo" value={f.responsavel_id} onChange={campo("responsavel_id")}>
            <option value="">Ninguém</option>
            {(responsaveis.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
          </select>
        </div>
      </div>
      <div><label className="rotulo">Observação</label>
        <textarea className="campo min-h-[70px]" maxLength={2000} placeholder="Condições combinadas, desconto, contato do financeiro do cliente…" value={f.observacao} onChange={campo("observacao")} />
      </div>
      <p className="flex items-start gap-1.5 text-xs text-folha-900/55">
        <CalendarClock size={14} className="mt-0.5 shrink-0" />
        {f.status === "teste"
          ? "Durante o teste nada é cobrado. Quando virar cliente, use “Virou cliente” e a cobrança começa."
          : "Sem a próxima cobrança preenchida: contrato que começou há até 30 dias é cobrado desde o início; mais antigo, a partir da próxima data, sem cobrar o que já passou."}
      </p>
      {salvar.error && <Erro erro={salvar.error} />}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button>
        <button className="btn-primario" disabled={salvar.isPending || !valor || (!assinatura && !f.conta_id)}>{assinatura ? "Salvar" : "Cadastrar"}</button>
      </div>
    </form>
  );
}
