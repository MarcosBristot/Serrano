/** Financeiro da Serrano: contas a pagar e a receber, resultado do mês e categorias. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, ArrowDownCircle, ArrowUpCircle, Check, ChevronLeft, ChevronRight, Plus, Repeat, Scale, Search, Tags, Trash2, X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { Cabecalho, Carregando, Erro, Kpi, Selo, Vazio } from "../../componentes/ui";
import { api } from "../../lib/api";
import {
  ROTULO_FORMA, ROTULO_RECORRENCIA_FIN, ROTULO_STATUS_LANC, brl, deCentavos, paraCentavos,
  type Categoria, type Forma, type Lancamento, type RecorrenciaFin, type ResumoFin, type StatusLanc, type TipoLanc,
} from "../financeiro";
import { useSessaoOs } from "../sessao";

// Validadas (dataviz) contra o fundo escuro dos cartões: faixa de luminosidade, daltonismo e contraste.
const COR = { receita: "#6fa82e", despesa: "#ec4899" } as const;
const MESES_LONGOS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const hojeIso = () => new Date().toLocaleDateString("sv-SE");
const dataCurta = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");

interface Contas { id: string; nome: string }

export default function Financeiro() {
  const { pode } = useSessaoOs();
  const editar = pode("financeiro", "editar");
  const [params, setParams] = useSearchParams();
  const agora = new Date();
  const [ano, setAno] = useState(agora.getFullYear());
  const [mes, setMes] = useState(agora.getMonth() + 1);
  const [tipo, setTipo] = useState<TipoLanc | "">("");
  const [status, setStatus] = useState<StatusLanc | "">("");
  const [busca, setBusca] = useState("");
  const vencidos = params.get("vencidos") === "1";
  const [aberto, setAberto] = useState<Lancamento | "novo" | null>(params.get("novo") === "1" && editar ? "novo" : null);
  const [categoriasAbertas, setCategoriasAbertas] = useState(false);

  const mover = (d: number) => {
    const m = mes + d;
    setAno(ano + Math.floor((m - 1) / 12));
    setMes(((m - 1 + 12) % 12) + 1);
    if (vencidos) setParams({});
  };
  const resumo = useQuery({
    queryKey: ["os", "financeiro", "resumo", ano, mes],
    queryFn: () => api<ResumoFin>("/os/financeiro/resumo", { params: { ano, mes } }),
  });
  const lancamentos = useQuery({
    queryKey: ["os", "financeiro", "lancamentos", ano, mes, tipo, status, busca, vencidos],
    queryFn: () => api<Lancamento[]>("/os/financeiro/lancamentos", {
      params: vencidos
        ? { atrasados: true, tipo: tipo || undefined, busca: busca.trim() || undefined }
        : { ano, mes, tipo: tipo || undefined, status: status || undefined, busca: busca.trim() || undefined },
    }),
  });
  const r = resumo.data;
  const resultado = r ? r.receitas - r.despesas : 0;
  const atrasos = r ? r.atrasados.receber_qtd + r.atrasados.pagar_qtd : 0;

  return (
    <>
      <Cabecalho
        titulo="Financeiro"
        sub="Contas a pagar e a receber da Serrano. Lançamentos recorrentes se repetem sozinhos quando são pagos."
        acoes={editar && (
          <>
            <button className="btn-secundario" onClick={() => setCategoriasAbertas((v) => !v)}><Tags size={16} /> Categorias</button>
            <button className="btn-primario" onClick={() => setAberto("novo")}><Plus size={16} /> Novo lançamento</button>
          </>
        )}
      />
      {categoriasAbertas && <Categorias aoFechar={() => setCategoriasAbertas(false)} />}
      {aberto && <FormLancamento lancamento={aberto === "novo" ? undefined : aberto} editar={editar} aoFechar={() => setAberto(null)} />}

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <button className="btn-secundario !px-2" aria-label="Mês anterior" onClick={() => mover(-1)}><ChevronLeft size={18} /></button>
        <span className="min-w-[170px] text-center font-display text-lg font-bold">
          {MESES_LONGOS[mes - 1]} de {ano}
        </span>
        <button className="btn-secundario !px-2" aria-label="Próximo mês" onClick={() => mover(1)}><ChevronRight size={18} /></button>
        <button className="text-sm font-semibold text-broto-300 hover:underline" onClick={() => { setAno(agora.getFullYear()); setMes(agora.getMonth() + 1); }}>Hoje</button>
      </div>

      {resumo.error ? <Erro erro={resumo.error} /> : (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <Kpi rotulo="Receitas do mês" valor={r ? brl(r.receitas) : "…"} icone={ArrowUpCircle}
            detalhe={r && `${brl(r.recebido)} recebido`} />
          <Kpi rotulo="Despesas do mês" valor={r ? brl(r.despesas) : "…"} icone={ArrowDownCircle} tom="rosa"
            detalhe={r && `${brl(r.pago)} pago`} />
          <Kpi rotulo="Resultado previsto" valor={r ? brl(resultado) : "…"} icone={Scale} tom={resultado < 0 ? "rosa" : "ceu"}
            detalhe={r && `Realizado até agora: ${brl(r.recebido - r.pago)}`} />
          <Kpi rotulo="Em atraso" valor={r ? String(atrasos) : "…"} icone={AlertTriangle} tom={atrasos ? "trigo" : "folha"}
            detalhe={r && (atrasos
              ? <button className="font-semibold text-trigo-300 hover:underline" onClick={() => setParams({ vencidos: "1" })}>
                  {brl(r.atrasados.receber)} a receber · {brl(r.atrasados.pagar)} a pagar
                </button>
              : "Nada vencido")} />
        </div>
      )}

      {r && (r.meses.length > 0 || r.categorias.length > 0) && (
        <div className="mb-6 grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <GraficoMeses meses={r.meses} ano={ano} mes={mes} />
          <PorCategoria categorias={r.categorias} />
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex max-w-full shrink-0 gap-1 overflow-x-auto rounded-xl [scrollbar-width:none] border border-white/10 bg-white/5 p-1 [&>*]:shrink-0 [&>*]:whitespace-nowrap">
          {([["", "Tudo"], ["receita", "Receitas"], ["despesa", "Despesas"]] as const).map(([v, t]) => (
            <button key={v} onClick={() => setTipo(v)} className={`aba ${tipo === v ? "aba-ativa" : ""}`}>{t}</button>
          ))}
        </div>
        {!vencidos && (
          <select className="campo !w-auto" value={status} onChange={(e) => setStatus(e.target.value as StatusLanc | "")} aria-label="Situação">
            <option value="">Qualquer situação</option>
            {(Object.keys(ROTULO_STATUS_LANC) as StatusLanc[]).map((s) => <option key={s} value={s}>{ROTULO_STATUS_LANC[s]}</option>)}
          </select>
        )}
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-folha-900/40" />
          <input className="campo !pl-9" placeholder="Buscar descrição ou cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        {vencidos && (
          <button className="inline-flex items-center gap-1 rounded-full bg-trigo-400/15 px-3 py-1 text-sm font-semibold text-trigo-300 ring-1 ring-trigo-400/30" onClick={() => setParams({})}>
            Só vencidos, de todos os meses <X size={14} />
          </button>
        )}
      </div>

      {lancamentos.isLoading ? <Carregando /> : lancamentos.error ? <Erro erro={lancamentos.error} /> : (lancamentos.data ?? []).length === 0 ? (
        <Vazio
          titulo={vencidos ? "Nada vencido" : "Nenhum lançamento neste mês"}
          texto={vencidos ? "Todas as contas estão em dia." : "Lance as receitas e despesas da Serrano, como a nuvem, as ferramentas e as assinaturas dos clientes."}
        />
      ) : (
        <TabelaLancamentos itens={lancamentos.data ?? []} editar={editar} aoAbrir={setAberto} />
      )}
    </>
  );
}

// ---------------------------------------------------------------- gráficos
function GraficoMeses({ meses, ano, mes }: { meses: ResumoFin["meses"]; ano: number; mes: number }) {
  const [foco, setFoco] = useState<number | null>(null);
  // Sempre os 6 meses até o selecionado, com zero onde não há lançamento.
  const serie = useMemo(() => Array.from({ length: 6 }, (_, i) => {
    const d = new Date(ano, mes - 6 + i, 1);
    const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const achado = meses.find((m) => m.mes === chave);
    return { chave, rotulo: MESES[d.getMonth()], receitas: achado?.receitas ?? 0, despesas: achado?.despesas ?? 0 };
  }), [meses, ano, mes]);
  const max = Math.max(1, ...serie.flatMap((s) => [s.receitas, s.despesas]));
  const L = 520, A = 180, base = 150, topo = 12, grupo = L / 6, barra = 22;
  const y = (v: number) => base - (v / max) * (base - topo);
  return (
    <div className="cartao p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">Receitas e despesas · 6 meses</h2>
        <div className="flex gap-4 text-xs text-folha-900/70">
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: COR.receita }} />Receitas</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: COR.despesa }} />Despesas</span>
        </div>
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${L} ${A}`} className="w-full" role="img" aria-label="Receitas e despesas dos últimos 6 meses">
          {[0.5, 1].map((f) => (
            <line key={f} x1={0} x2={L} y1={y(max * f)} y2={y(max * f)} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 4" />
          ))}
          <line x1={0} x2={L} y1={base} y2={base} stroke="rgba(255,255,255,0.2)" />
          {serie.map((s, i) => {
            const cx = grupo * i + grupo / 2;
            return (
              <g key={s.chave} onMouseEnter={() => setFoco(i)} onMouseLeave={() => setFoco(null)}>
                <rect x={grupo * i} y={0} width={grupo} height={A} fill={foco === i ? "rgba(255,255,255,0.04)" : "transparent"} />
                {([["receitas", -1], ["despesas", 1]] as const).map(([k, lado]) => {
                  const v = s[k];
                  const h = Math.max(v > 0 ? 2 : 0, base - y(v));
                  const x = cx + (lado < 0 ? -barra - 1 : 1);
                  return v > 0 ? (
                    <path key={k} fill={k === "receitas" ? COR.receita : COR.despesa}
                      d={`M${x},${base} v${-(h - 4)} q0,-4 4,-4 h${barra - 8} q4,0 4,4 v${h - 4} z`} />
                  ) : null;
                })}
                <text x={cx} y={base + 18} textAnchor="middle" fontSize={12}
                  className={i === 5 ? "fill-folha-950 font-semibold" : "fill-folha-900/55"}>{s.rotulo}</text>
              </g>
            );
          })}
        </svg>
        {foco !== null && (
          <div className="pointer-events-none absolute top-0 z-10 w-max -translate-x-1/2 rounded-xl border border-white/10 bg-noite-900/95 px-3 py-2 text-xs shadow-lg"
            style={{ left: `${((foco + 0.5) / 6) * 100}%` }}>
            <div className="mb-1 font-semibold capitalize">{serie[foco].rotulo}</div>
            <div className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: COR.receita }} />Receitas {brl(serie[foco].receitas)}</div>
            <div className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: COR.despesa }} />Despesas {brl(serie[foco].despesas)}</div>
            <div className="mt-1 border-t border-white/10 pt-1 font-semibold">Resultado {brl(serie[foco].receitas - serie[foco].despesas)}</div>
          </div>
        )}
      </div>
    </div>
  );
}

function PorCategoria({ categorias }: { categorias: ResumoFin["categorias"] }) {
  const [tipo, setTipo] = useState<TipoLanc>("despesa");
  const itens = categorias.filter((c) => c.tipo === tipo);
  const total = itens.reduce((s, c) => s + c.total, 0);
  const max = Math.max(1, ...itens.map((c) => c.total));
  return (
    <div className="cartao p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="whitespace-nowrap font-bold">Por categoria no mês</h2>
        <div className="flex gap-1 rounded-lg border border-white/10 bg-white/5 p-0.5 text-xs">
          {(["despesa", "receita"] as const).map((t) => (
            <button key={t} onClick={() => setTipo(t)} className={`rounded-md px-2 py-1 font-semibold ${tipo === t ? "bg-white/10 text-folha-950" : "text-folha-900/60"}`}>
              {t === "despesa" ? "Despesas" : "Receitas"}
            </button>
          ))}
        </div>
      </div>
      {itens.length === 0 ? <p className="py-6 text-center text-sm text-folha-900/50">Sem {tipo === "despesa" ? "despesas" : "receitas"} neste mês.</p> : (
        <ul className="space-y-2.5">
          {itens.slice(0, 7).map((c) => (
            <li key={c.nome} title={`${c.nome}: ${brl(c.total)}`}>
              <div className="mb-1 flex justify-between gap-2 text-sm">
                <span className="truncate text-folha-900/80">{c.nome}</span>
                <span className="shrink-0 tabular-nums text-folha-950">{brl(c.total)} <span className="text-xs text-folha-900/50">{Math.round((c.total / total) * 100)}%</span></span>
              </div>
              <div className="h-2 rounded-full bg-white/5">
                <div className="h-2 rounded-full" style={{ width: `${(c.total / max) * 100}%`, background: COR[tipo] }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- lista
function TabelaLancamentos({ itens, editar, aoAbrir }: { itens: Lancamento[]; editar: boolean; aoAbrir: (l: Lancamento) => void }) {
  const qc = useQueryClient();
  const hoje = hojeIso();
  const baixar = useMutation({
    mutationFn: (l: Lancamento) => api(`/os/financeiro/lancamentos/${l.id}`, { metodo: "PATCH", corpo: { status: "pago" } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["os", "financeiro"] }),
  });
  return (
    <div className="cartao overflow-hidden">
      {baixar.error && <div className="p-3"><Erro erro={baixar.error} /></div>}
      <ul className="divide-y divide-white/5">
        {itens.map((l) => {
          const atrasado = l.status === "pendente" && l.vencimento < hoje;
          return (
            <li key={l.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-white/[0.03] ${l.status === "cancelado" ? "opacity-50" : ""}`}>
              <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => aoAbrir(l)}>
                <span className="w-12 shrink-0 text-center">
                  <span className={`block font-display text-lg font-bold leading-none ${atrasado ? "text-rose-300" : ""}`}>{l.vencimento.slice(8)}</span>
                  <span className="text-[11px] uppercase text-folha-900/50">{MESES[Number(l.vencimento.slice(5, 7)) - 1]}</span>
                </span>
                <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: COR[l.tipo] }} aria-hidden />
                <span className="min-w-0">
                  <span className={`block truncate font-semibold ${l.status === "cancelado" ? "line-through" : ""}`}>{l.descricao}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-folha-900/55">
                    <span>{l.tipo === "receita" ? "Receita" : "Despesa"}</span>
                    {l.categoria_nome && <span>· {l.categoria_nome}</span>}
                    {l.conta_nome && <span>· {l.conta_nome}</span>}
                    {l.recorrencia && <span className="inline-flex items-center gap-0.5">· <Repeat size={11} /> {ROTULO_RECORRENCIA_FIN[l.recorrencia]}</span>}
                  </span>
                </span>
              </button>
              <span className="ml-auto text-right">
                <span className="block font-display font-bold tabular-nums">{l.tipo === "despesa" ? "− " : "+ "}{brl(l.valor_centavos)}</span>
                {l.status === "pago" ? <Selo tom="ok"><Check size={11} /> {l.tipo === "receita" ? "Recebido" : "Pago"} {l.pago_em && dataCurta(l.pago_em)}</Selo>
                  : l.status === "cancelado" ? <Selo>Cancelado</Selo>
                  : atrasado ? <Selo tom="alto"><AlertTriangle size={11} /> Atrasado</Selo>
                  : <Selo tom="atencao">Pendente</Selo>}
              </span>
              {editar && l.status === "pendente" && (
                <button className="btn-secundario !py-1.5 text-sm" disabled={baixar.isPending} onClick={() => baixar.mutate(l)}>
                  <Check size={15} /> {l.tipo === "receita" ? "Recebi" : "Paguei"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <TotaisDaLista itens={itens} />
    </div>
  );
}

function TotaisDaLista({ itens }: { itens: Lancamento[] }) {
  const validos = itens.filter((l) => l.status !== "cancelado");
  const soma = (t: TipoLanc) => validos.filter((l) => l.tipo === t).reduce((s, l) => s + l.valor_centavos, 0);
  return (
    <div className="flex flex-wrap justify-end gap-x-6 gap-y-1 border-t border-white/10 bg-white/[0.02] px-4 py-3 text-sm">
      <span className="text-folha-900/60">{validos.length} lançamento(s)</span>
      <span>Receitas <b className="tabular-nums">{brl(soma("receita"))}</b></span>
      <span>Despesas <b className="tabular-nums">{brl(soma("despesa"))}</b></span>
      <span>Saldo <b className="tabular-nums">{brl(soma("receita") - soma("despesa"))}</b></span>
    </div>
  );
}

// ---------------------------------------------------------------- formulário
function useCategorias() {
  return useQuery({ queryKey: ["os", "financeiro", "categorias"], queryFn: () => api<Categoria[]>("/os/financeiro/categorias") });
}

function FormLancamento({ lancamento, editar, aoFechar }: { lancamento?: Lancamento; editar: boolean; aoFechar: () => void }) {
  const qc = useQueryClient();
  const categorias = useCategorias();
  const { pode } = useSessaoOs();
  const contas = useQuery({
    queryKey: ["os", "contas", "nomes"],
    queryFn: () => api<Contas[]>("/os/contas"),
    enabled: pode("clientes"),
  });
  const [f, setF] = useState({
    tipo: (lancamento?.tipo ?? "despesa") as TipoLanc,
    descricao: lancamento?.descricao ?? "",
    valor: lancamento ? deCentavos(lancamento.valor_centavos) : "",
    vencimento: lancamento?.vencimento ?? hojeIso(),
    categoria_id: lancamento?.categoria_id ?? "",
    conta_id: lancamento?.conta_id ?? "",
    forma: (lancamento?.forma ?? "") as Forma | "",
    recorrencia: (lancamento?.recorrencia ?? "") as RecorrenciaFin | "",
    observacao: lancamento?.observacao ?? "",
    pago: lancamento ? lancamento.status === "pago" : false,
    pago_em: lancamento?.pago_em ?? hojeIso(),
  });
  const valor = paraCentavos(f.valor);
  const invalidar = () => qc.invalidateQueries({ queryKey: ["os", "financeiro"] });
  const salvar = useMutation({
    mutationFn: () => {
      const corpo = {
        descricao: f.descricao, valor_centavos: valor, vencimento: f.vencimento,
        categoria_id: f.categoria_id || null, conta_id: f.conta_id || null, forma: f.forma || null,
        recorrencia: f.recorrencia || null, observacao: f.observacao || null,
      };
      if (!lancamento) {
        return api("/os/financeiro/lancamentos", { metodo: "POST", corpo: { ...corpo, tipo: f.tipo, pago_em: f.pago ? f.pago_em : null } });
      }
      const status = lancamento.status === "cancelado" ? "cancelado" : f.pago ? "pago" : "pendente";
      return api(`/os/financeiro/lancamentos/${lancamento.id}`, {
        metodo: "PATCH", corpo: { ...corpo, status, pago_em: f.pago ? f.pago_em : null },
      });
    },
    onSuccess: () => { invalidar(); aoFechar(); },
  });
  const mudarStatus = useMutation({
    mutationFn: (status: StatusLanc) => api(`/os/financeiro/lancamentos/${lancamento!.id}`, { metodo: "PATCH", corpo: { status } }),
    onSuccess: () => { invalidar(); aoFechar(); },
  });
  const remover = useMutation({
    mutationFn: () => api(`/os/financeiro/lancamentos/${lancamento!.id}`, { metodo: "DELETE" }),
    onSuccess: () => { invalidar(); aoFechar(); },
  });
  const cats = (categorias.data ?? []).filter((c) => c.tipo === f.tipo && (c.ativo || c.id === f.categoria_id));
  const so = !editar;
  return (
    <form className="cartao mb-5 space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); if (valor) salvar.mutate(); }}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{lancamento ? (so ? "Lançamento" : "Editar lançamento") : "Novo lançamento"}</h2>
        <button type="button" onClick={aoFechar} aria-label="Fechar" className="text-folha-900/60 hover:text-folha-950"><X size={18} /></button>
      </div>
      {!lancamento && (
        <div className="flex max-w-full shrink-0 gap-1 overflow-x-auto rounded-xl [scrollbar-width:none] border border-white/10 bg-white/5 p-1 [&>*]:shrink-0 [&>*]:whitespace-nowrap sm:w-fit">
          {(["despesa", "receita"] as const).map((t) => (
            <button type="button" key={t} onClick={() => setF({ ...f, tipo: t, categoria_id: "" })} className={`aba ${f.tipo === t ? "aba-ativa" : ""}`}>
              {t === "despesa" ? "Despesa (a pagar)" : "Receita (a receber)"}
            </button>
          ))}
        </div>
      )}
      <fieldset disabled={so} className="grid gap-4 sm:grid-cols-[1fr_160px_170px]">
        <div><label className="rotulo">Descrição</label>
          <input className="campo" required minLength={2} maxLength={200} placeholder={f.tipo === "despesa" ? "Ex.: Servidor de nuvem" : "Ex.: Assinatura da Fazenda X"} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} />
        </div>
        <div><label className="rotulo">Valor (R$)</label>
          <input className="campo tabular-nums" required inputMode="decimal" placeholder="0,00" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })}
            aria-invalid={f.valor !== "" && !valor} />
        </div>
        <div><label className="rotulo">Vencimento</label>
          <input type="date" className="campo" required value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} />
        </div>
        <div><label className="rotulo">Categoria</label>
          <select className="campo" value={f.categoria_id} onChange={(e) => setF({ ...f, categoria_id: e.target.value })}>
            <option value="">Sem categoria</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
        <div><label className="rotulo">Forma</label>
          <select className="campo" value={f.forma} onChange={(e) => setF({ ...f, forma: e.target.value as Forma | "" })}>
            <option value="">—</option>
            {(Object.keys(ROTULO_FORMA) as Forma[]).map((k) => <option key={k} value={k}>{ROTULO_FORMA[k]}</option>)}
          </select>
        </div>
        <div><label className="rotulo">Repetir</label>
          <select className="campo" value={f.recorrencia} onChange={(e) => setF({ ...f, recorrencia: e.target.value as RecorrenciaFin | "" })}>
            <option value="">Não repete</option>
            {(Object.keys(ROTULO_RECORRENCIA_FIN) as RecorrenciaFin[]).map((k) => <option key={k} value={k}>{ROTULO_RECORRENCIA_FIN[k]}</option>)}
          </select>
        </div>
        {contas.data && (
          <div className="sm:col-span-3"><label className="rotulo">Cliente (opcional)</label>
            <select className="campo" value={f.conta_id} onChange={(e) => setF({ ...f, conta_id: e.target.value })}>
              <option value="">Nenhum</option>
              {contas.data.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
        )}
        <div className="sm:col-span-3"><label className="rotulo">Observação</label>
          <textarea className="campo min-h-[60px]" maxLength={2000} placeholder="Nº da nota, combinado com o cliente…" value={f.observacao} onChange={(e) => setF({ ...f, observacao: e.target.value })} />
        </div>
        {lancamento?.status !== "cancelado" && (
          <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" className="h-4 w-4 accent-broto-500" checked={f.pago} onChange={(e) => setF({ ...f, pago: e.target.checked })} />
              {f.tipo === "receita" ? "Já recebido" : "Já pago"}
            </label>
            {f.pago && <input type="date" className="campo !w-auto" aria-label="Data do pagamento" value={f.pago_em} onChange={(e) => setF({ ...f, pago_em: e.target.value })} />}
            {f.recorrencia && <span className="text-xs text-folha-900/55">Ao ser pago, o próximo é criado automaticamente.</span>}
          </div>
        )}
      </fieldset>
      {lancamento && <p className="text-xs text-folha-900/50">Lançado por {lancamento.criado_por_nome ?? "—"} em {new Date(lancamento.criado_em).toLocaleDateString("pt-BR")}.</p>}
      {(salvar.error || mudarStatus.error || remover.error) && <Erro erro={salvar.error || mudarStatus.error || remover.error} />}
      {editar && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            {lancamento && lancamento.status !== "cancelado" && (
              <button type="button" className="btn-secundario" onClick={() => mudarStatus.mutate("cancelado")}>Cancelar lançamento</button>
            )}
            {lancamento?.status === "cancelado" && (
              <button type="button" className="btn-secundario" onClick={() => mudarStatus.mutate("pendente")}>Reativar</button>
            )}
            {lancamento && (
              <button type="button" className="btn-secundario !text-rose-300" onClick={() => { if (confirm("Excluir este lançamento? Não dá para desfazer.")) remover.mutate(); }}>
                <Trash2 size={15} /> Excluir
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn-secundario" onClick={aoFechar}>Fechar</button>
            <button className="btn-primario" disabled={salvar.isPending || !valor}>{lancamento ? "Salvar" : "Lançar"}</button>
          </div>
        </div>
      )}
    </form>
  );
}

// ---------------------------------------------------------------- categorias
function Categorias({ aoFechar }: { aoFechar: () => void }) {
  const qc = useQueryClient();
  const categorias = useCategorias();
  const [nova, setNova] = useState({ nome: "", tipo: "despesa" as TipoLanc });
  const salvar = useMutation({
    mutationFn: (c: { id?: string; nome: string; tipo: TipoLanc; ativo: boolean }) => c.id
      ? api(`/os/financeiro/categorias/${c.id}`, { metodo: "PUT", corpo: c })
      : api("/os/financeiro/categorias", { metodo: "POST", corpo: c }),
    onSuccess: () => { setNova({ ...nova, nome: "" }); qc.invalidateQueries({ queryKey: ["os", "financeiro"] }); },
  });
  return (
    <div className="cartao mb-5 p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-bold">Categorias</h2>
        <button onClick={aoFechar} aria-label="Fechar" className="text-folha-900/60 hover:text-folha-950"><X size={18} /></button>
      </div>
      {categorias.isLoading ? <Carregando /> : (
        <div className="grid gap-5 sm:grid-cols-2">
          {(["despesa", "receita"] as const).map((t) => (
            <div key={t}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-folha-900/55">{t === "despesa" ? "Despesas" : "Receitas"}</h3>
              <ul className="flex flex-wrap gap-1.5">
                {(categorias.data ?? []).filter((c) => c.tipo === t).map((c) => (
                  <li key={c.id}>
                    <button
                      title={c.ativo ? "Clique para desativar" : "Clique para reativar"}
                      onClick={() => salvar.mutate({ ...c, ativo: !c.ativo })}
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${c.ativo ? "bg-white/5 ring-white/10" : "text-folha-900/40 line-through ring-white/5"}`}
                    >{c.nome}</button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); salvar.mutate({ ...nova, ativo: true }); }}>
        <select className="campo !w-auto" value={nova.tipo} onChange={(e) => setNova({ ...nova, tipo: e.target.value as TipoLanc })} aria-label="Tipo da categoria">
          <option value="despesa">Despesa</option>
          <option value="receita">Receita</option>
        </select>
        <input className="campo min-w-[180px] flex-1 sm:max-w-xs" required minLength={2} maxLength={60} placeholder="Nova categoria" value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} />
        <button className="btn-primario" disabled={salvar.isPending}><Plus size={16} /> Adicionar</button>
      </form>
      {salvar.error && <div className="mt-3"><Erro erro={salvar.error} /></div>}
    </div>
  );
}
