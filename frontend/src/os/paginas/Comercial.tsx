/** Comercial: funil de oportunidades (arrastar entre etapas), nova oportunidade e detalhes. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Download, Plus, Target, TrendingUp, Trophy, X, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Cabecalho, Carregando, Erro, Kpi, Selo } from "../../componentes/ui";
import { api } from "../../lib/api";
import { data, haQuanto } from "../../lib/formato";
import { Gaveta, LinhaDoTempo } from "../componentes";
import {
  ETAPAS_ABERTAS, ORIGENS, ROTULO_ETAPA, ROTULO_ORIGEM_CRM, numOuNulo, reais,
  type Conta, type Etapa, type Funil, type Oportunidade, type Plano,
} from "../crm";
import { useSessaoOs } from "../sessao";
import { useResponsaveis } from "../consultas";

const CHAVE_FUNIL = ["os", "funil"];

export default function Comercial() {
  const { pode } = useSessaoOs();
  const editar = pode("comercial", "editar");
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [nova, setNova] = useState(false);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [soMinhas, setSoMinhas] = useState(false);
  const { eu } = useSessaoOs();
  const funil = useQuery({ queryKey: CHAVE_FUNIL, queryFn: () => api<Funil>("/os/funil") });

  const mover = useMutation({
    mutationFn: ({ id, etapa }: { id: string; etapa: Etapa }) =>
      api<Oportunidade>(`/os/oportunidades/${id}`, { metodo: "PATCH", corpo: { etapa } }),
    onMutate: async ({ id, etapa }) => {
      await qc.cancelQueries({ queryKey: CHAVE_FUNIL });
      const antes = qc.getQueryData<Funil>(CHAVE_FUNIL);
      if (antes) qc.setQueryData<Funil>(CHAVE_FUNIL, { ...antes, oportunidades: antes.oportunidades.map((o) => (o.id === id ? { ...o, etapa } : o)) });
      return { antes };
    },
    onError: (_e, _v, ctx) => ctx?.antes && qc.setQueryData(CHAVE_FUNIL, ctx.antes),
    onSettled: () => qc.invalidateQueries({ queryKey: ["os"] }),
  });
  const importar = useMutation({
    mutationFn: () => api<{ importados: number }>("/os/comercial/importar", { metodo: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["os"] }),
  });

  const filtroConta = params.get("conta");
  const aberta = params.get("op");
  const lista = useMemo(
    () => (funil.data?.oportunidades ?? []).filter((o) => (!soMinhas || o.responsavel_id === eu?.id) && (!filtroConta || o.conta_id === filtroConta)),
    [funil.data, soMinhas, eu, filtroConta],
  );

  if (funil.isLoading) return <Carregando />;
  if (funil.error || !funil.data) return <Erro erro={funil.error} />;
  const f = funil.data;
  const abertas = lista.filter((o) => ETAPAS_ABERTAS.includes(o.etapa));
  const fechadas = lista.filter((o) => !ETAPAS_ABERTAS.includes(o.etapa));
  const ganhas = fechadas.filter((o) => o.etapa === "ganha");
  const abrir = (id: string | null) => {
    const p = new URLSearchParams(params);
    if (id) p.set("op", id); else p.delete("op");
    setParams(p, { replace: true });
  };

  return (
    <>
      <Cabecalho
        titulo="Comercial"
        sub="Funil de vendas: do primeiro contato ao cliente. Leads do site e pedidos de plano feitos no app entram sozinhos."
        acoes={editar && (
          <>
            <button className="btn-secundario" onClick={() => importar.mutate()} disabled={importar.isPending} title="Os novos contatos entram sozinhos a cada 5 minutos">
              <Download size={15} /> {importar.isPending ? "Buscando…" : "Buscar novos leads"}
            </button>
            <button className="btn-primario" onClick={() => setNova(true)}><Plus size={16} /> Nova oportunidade</button>
          </>
        )}
      />
      {importar.data && (
        <p className="mb-4 text-sm text-broto-300">
          {importar.data.importados ? `${importar.data.importados} lead(s) novo(s) entraram no funil.` : "Nenhum lead novo agora."}
        </p>
      )}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="Em aberto" valor={String(abertas.length)} unidade="oportunidades" icone={CalendarClock} />
        <Kpi rotulo="Potencial mensal" valor={reais(abertas.reduce((s, o) => s + (o.valor_mensal_centavos ?? 0), 0))} icone={TrendingUp} tom="ceu" />
        <Kpi rotulo="Previsão ponderada" valor={reais(soMinhas || filtroConta ? abertas.reduce((s, o) => s + Math.floor(((o.valor_mensal_centavos ?? 0) * (f.etapas.find((e) => e.etapa === o.etapa)?.probabilidade ?? 0)) / 100), 0) : f.ponderado_mensal_centavos)} icone={Target} tom="trigo" detalhe="valor × chance de cada etapa" />
        <Kpi rotulo="Ganhas (60 dias)" valor={String(ganhas.length)} unidade={reais(ganhas.reduce((s, o) => s + (o.valor_mensal_centavos ?? 0), 0)) + "/mês"} icone={Trophy} />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={soMinhas} onChange={(e) => setSoMinhas(e.target.checked)} /> Só as minhas</label>
        {filtroConta && (
          <button className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-xs" onClick={() => { params.delete("conta"); setParams(params); }}>
            Filtrando uma conta <X size={12} />
          </button>
        )}
      </div>

      <div className="-mx-4 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0">
        <div className="grid min-w-[880px] grid-cols-5 gap-3">
          {ETAPAS_ABERTAS.map((etapa) => {
            const itens = abertas.filter((o) => o.etapa === etapa);
            const info = f.etapas.find((e) => e.etapa === etapa);
            return (
              <div
                key={etapa}
                className={`flex min-h-[300px] flex-col rounded-2xl border p-2 transition ${arrastando ? "border-broto-400/30 bg-broto-500/[0.04]" : "border-white/10 bg-white/[0.03]"}`}
                onDragOver={(e) => editar && e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData("text/plain");
                  const atual = f.oportunidades.find((o) => o.id === id);
                  if (id && atual && atual.etapa !== etapa) mover.mutate({ id, etapa });
                  setArrastando(null);
                }}
              >
                <div className="mb-2 flex items-baseline justify-between px-1.5 pt-1">
                  <span className="text-sm font-bold">{ROTULO_ETAPA[etapa]} <span className="font-normal text-folha-900/50">{itens.length}</span></span>
                  <span className="text-[11px] text-folha-900/45">{info?.probabilidade}%</span>
                </div>
                <div className="mb-2 px-1.5 text-xs text-folha-900/55">{reais(itens.reduce((s, o) => s + (o.valor_mensal_centavos ?? 0), 0))}/mês</div>
                <div className="flex flex-1 flex-col gap-2">
                  {itens.map((o) => (
                    <button
                      key={o.id}
                      draggable={editar}
                      onDragStart={(e) => { e.dataTransfer.setData("text/plain", o.id); setArrastando(o.id); }}
                      onDragEnd={() => setArrastando(null)}
                      onClick={() => abrir(o.id)}
                      className={`rounded-xl border border-white/10 bg-noite-900/80 p-3 text-left transition hover:border-broto-400/40 ${arrastando === o.id ? "opacity-40" : ""}`}
                    >
                      <div className="text-sm font-semibold leading-snug">{o.conta_nome}</div>
                      <div className="mt-0.5 text-xs text-folha-900/60">{o.titulo}</div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        {o.valor_mensal_centavos != null && <span className="font-semibold text-broto-300">{reais(o.valor_mensal_centavos)}/mês</span>}
                        {o.previsao_fechamento && (
                          <span className={new Date(o.previsao_fechamento) < new Date(new Date().toDateString()) ? "text-rose-300" : "text-folha-900/50"}>
                            {data(o.previsao_fechamento)}
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[11px] text-folha-900/45">
                        <span>{o.responsavel_nome ?? "sem responsável"}</span>
                        <span>{haQuanto(o.atualizado_em)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {fechadas.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-folha-900/60">Fechadas nos últimos 60 dias</h3>
          <div className="cartao divide-y divide-white/5">
            {fechadas.map((o) => (
              <button key={o.id} onClick={() => abrir(o.id)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-white/5">
                <span className="min-w-0">
                  <span className="font-semibold">{o.conta_nome}</span>
                  <span className="text-sm text-folha-900/55"> · {o.titulo}{o.motivo_perda ? ` · ${o.motivo_perda}` : ""}</span>
                </span>
                <Selo tom={o.etapa === "ganha" ? "ok" : "alto"}>{ROTULO_ETAPA[o.etapa]}</Selo>
              </button>
            ))}
          </div>
        </div>
      )}

      {nova && <NovaOportunidade aoFechar={() => setNova(false)} aoCriar={(id) => { setNova(false); abrir(id); }} />}
      {aberta && <DetalheOportunidade id={aberta} editar={editar} aoFechar={() => abrir(null)} />}
    </>
  );
}

function usePlanos() {
  return useQuery({ queryKey: ["os", "planos"], queryFn: () => api<Plano[]>("/os/planos"), staleTime: 300_000 });
}

/** Valor mensal sugerido pelo plano (anual dividido por 12). */
function valorDoPlano(planos: Plano[] | undefined, codigo: string, ciclo: string): string {
  const p = planos?.find((x) => x.codigo === codigo);
  if (!p || p.sob_consulta) return "";
  const c = ciclo === "anual" && p.preco_anual_centavos ? Math.round(p.preco_anual_centavos / 12) : p.preco_mensal_centavos;
  return String(c / 100);
}

function NovaOportunidade({ aoFechar, aoCriar }: { aoFechar: () => void; aoCriar: (id: string) => void }) {
  const qc = useQueryClient();
  const planos = usePlanos();
  const [modo, setModo] = useState<"nova" | "existente">("nova");
  const [buscaConta, setBuscaConta] = useState("");
  const contas = useQuery({
    queryKey: ["os", "contas", "", buscaConta],
    queryFn: () => api<Conta[]>("/os/contas", { params: { busca: buscaConta.trim() || undefined } }),
    enabled: modo === "existente",
  });
  const [f, setF] = useState({
    titulo: "", conta_id: "", nome: "", telefone: "", cidade: "", uf: "", maquinas: "",
    plano_codigo: "", ciclo: "mensal", valor: "", previsao_fechamento: "", origem: "indicacao",
  });
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const criar = useMutation({
    mutationFn: () => api<Oportunidade>("/os/oportunidades", {
      metodo: "POST",
      corpo: {
        titulo: f.titulo || (f.plano_codigo ? `Plano ${planos.data?.find((p) => p.codigo === f.plano_codigo)?.nome ?? f.plano_codigo}` : "Nova oportunidade"),
        origem: f.origem,
        maquinas: numOuNulo(f.maquinas),
        plano_codigo: f.plano_codigo || undefined,
        ciclo: f.plano_codigo ? f.ciclo : undefined,
        valor_mensal_centavos: f.valor ? Math.round(Number(f.valor.replace(",", ".")) * 100) : undefined,
        previsao_fechamento: f.previsao_fechamento || undefined,
        ...(modo === "existente"
          ? { conta_id: f.conta_id }
          : { nova_conta: { nome: f.nome, telefone: f.telefone || null, cidade: f.cidade || null, uf: f.uf || null, maquinas: numOuNulo(f.maquinas) } }),
      },
    }),
    onSuccess: (o) => { qc.invalidateQueries({ queryKey: ["os"] }); aoCriar(o.id); },
  });
  useEffect(() => {
    if (f.plano_codigo) setF((x) => ({ ...x, valor: valorDoPlano(planos.data, x.plano_codigo, x.ciclo) }));
  }, [f.plano_codigo, f.ciclo, planos.data]);

  return (
    <Gaveta titulo="Nova oportunidade" aoFechar={aoFechar}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); criar.mutate(); }}>
        <div className="flex max-w-full shrink-0 gap-1 overflow-x-auto rounded-xl [scrollbar-width:none] border border-white/10 bg-white/5 p-1 [&>*]:shrink-0 [&>*]:whitespace-nowrap">
          <button type="button" className={`aba flex-1 ${modo === "nova" ? "aba-ativa" : ""}`} onClick={() => setModo("nova")}>Lead novo</button>
          <button type="button" className={`aba flex-1 ${modo === "existente" ? "aba-ativa" : ""}`} onClick={() => setModo("existente")}>Conta já cadastrada</button>
        </div>
        {modo === "nova" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className="rotulo">Fazenda ou empresa</label><input className="campo" required minLength={2} {...campo("nome")} /></div>
            <div><label className="rotulo">Telefone / WhatsApp</label><input className="campo" {...campo("telefone")} /></div>
            <div className="grid grid-cols-[1fr_70px] gap-2">
              <div><label className="rotulo">Cidade</label><input className="campo" {...campo("cidade")} /></div>
              <div><label className="rotulo">UF</label><input className="campo uppercase" maxLength={2} {...campo("uf")} /></div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <input className="campo" placeholder="Buscar conta…" value={buscaConta} onChange={(e) => setBuscaConta(e.target.value)} />
            <select className="campo" required {...campo("conta_id")}>
              <option value="">Escolha a conta</option>
              {(contas.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}{c.cidade ? ` · ${c.cidade}` : ""}</option>)}
            </select>
          </div>
        )}
        <div><label className="rotulo">Título (opcional)</label><input className="campo" placeholder="Ex.: frota de 8 máquinas" {...campo("titulo")} /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="rotulo">Plano</label>
            <select className="campo" {...campo("plano_codigo")}>
              <option value="">A definir</option>
              {(planos.data ?? []).map((p) => <option key={p.codigo} value={p.codigo}>{p.nome}</option>)}
            </select>
          </div>
          <div><label className="rotulo">Ciclo</label>
            <select className="campo" disabled={!f.plano_codigo} {...campo("ciclo")}><option value="mensal">Mensal</option><option value="anual">Anual</option></select>
          </div>
          <div><label className="rotulo">Valor mensal (R$)</label><input className="campo" inputMode="decimal" {...campo("valor")} /></div>
          <div><label className="rotulo">Máquinas</label><input type="number" min={0} className="campo" {...campo("maquinas")} /></div>
          <div><label className="rotulo">Previsão de fechamento</label><input type="date" className="campo" {...campo("previsao_fechamento")} /></div>
          <div><label className="rotulo">Origem</label>
            <select className="campo" {...campo("origem")}>{ORIGENS.map((o) => <option key={o} value={o}>{ROTULO_ORIGEM_CRM[o]}</option>)}</select>
          </div>
        </div>
        {criar.error && <Erro erro={criar.error} />}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button>
          <button className="btn-primario" disabled={criar.isPending}>Criar</button>
        </div>
      </form>
    </Gaveta>
  );
}

function DetalheOportunidade({ id, editar, aoFechar }: { id: string; editar: boolean; aoFechar: () => void }) {
  const qc = useQueryClient();
  const planos = usePlanos();
  const responsaveis = useResponsaveis();
  const op = useQuery({ queryKey: ["os", "oportunidade", id], queryFn: () => api<Oportunidade>(`/os/oportunidades/${id}`) });
  const [f, setF] = useState<Record<string, string> | null>(null);
  const [perdendo, setPerdendo] = useState(false);
  const [motivo, setMotivo] = useState("");

  useEffect(() => {
    if (op.data) {
      const o = op.data;
      setF({
        titulo: o.titulo, plano_codigo: o.plano_codigo ?? "", ciclo: o.ciclo ?? "mensal",
        valor: o.valor_mensal_centavos != null ? String(o.valor_mensal_centavos / 100) : "",
        maquinas: o.maquinas?.toString() ?? "", previsao_fechamento: o.previsao_fechamento ?? "",
        responsavel_id: o.responsavel_id ?? "", origem: o.origem,
      });
    }
  }, [op.data]);

  const salvar = useMutation({
    mutationFn: (corpo: Record<string, unknown>) => api<Oportunidade>(`/os/oportunidades/${id}`, { metodo: "PATCH", corpo }),
    onSuccess: (o) => {
      qc.setQueryData(["os", "oportunidade", id], o);
      qc.invalidateQueries({ queryKey: ["os"] });
      setPerdendo(false);
    },
  });
  const excluir = useMutation({
    mutationFn: () => api(`/os/oportunidades/${id}`, { metodo: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["os"] }); aoFechar(); },
  });

  if (op.isLoading || !f) return <Gaveta titulo="Oportunidade" aoFechar={aoFechar}><Carregando /></Gaveta>;
  if (op.error || !op.data) return <Gaveta titulo="Oportunidade" aoFechar={aoFechar}><Erro erro={op.error} /></Gaveta>;
  const o = op.data;
  const campo = (k: string) => ({ value: f[k], disabled: !editar, onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const aberta = ETAPAS_ABERTAS.includes(o.etapa);

  return (
    <Gaveta titulo={o.conta_nome} sub={<Link to={`/clientes/${o.conta_id}`} className="text-broto-300 hover:underline">Abrir ficha do cliente</Link>} aoFechar={aoFechar}>
      <div className="space-y-5">
        <div>
          <span className="rotulo">Etapa</span>
          <div className="flex flex-wrap gap-1">
            {ETAPAS_ABERTAS.map((e) => (
              <button
                key={e}
                disabled={!editar || salvar.isPending}
                onClick={() => e !== o.etapa && salvar.mutate({ etapa: e })}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ring-1 ${o.etapa === e ? "bg-broto-500/25 text-broto-100 ring-broto-400/50" : "text-folha-900/60 ring-white/10 hover:text-folha-950"}`}
              >
                {ROTULO_ETAPA[e]}
              </button>
            ))}
          </div>
          {editar && (
            <div className="mt-3 flex flex-wrap gap-2">
              {aberta ? (
                <>
                  <button className="btn-primario !py-1.5" disabled={salvar.isPending} onClick={() => salvar.mutate({ etapa: "ganha" })}><Trophy size={15} /> Ganhou</button>
                  <button className="btn-secundario !py-1.5 !text-rose-300" onClick={() => setPerdendo(true)}><XCircle size={15} /> Perdeu</button>
                </>
              ) : (
                <Selo tom={o.etapa === "ganha" ? "ok" : "alto"}>{ROTULO_ETAPA[o.etapa]}{o.fechada_em ? ` em ${data(o.fechada_em)}` : ""}</Selo>
              )}
            </div>
          )}
          {o.motivo_perda && <p className="mt-2 text-sm text-rose-200/80">Motivo: {o.motivo_perda}</p>}
          {o.etapa === "ganha" && (
            <p className="mt-2 text-xs text-folha-900/55">A conta virou cliente. A criação automática da assinatura e do projeto de implantação entra nas próximas fases.</p>
          )}
          {perdendo && (
            <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); salvar.mutate({ etapa: "perdida", motivo_perda: motivo }); }}>
              <input className="campo" required autoFocus placeholder="Por que perdeu? Ex.: preço, já usa outro sistema…" maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
              <div className="flex justify-end gap-2">
                <button type="button" className="btn-secundario !py-1.5" onClick={() => setPerdendo(false)}>Cancelar</button>
                <button className="btn-primario !py-1.5" disabled={!motivo.trim()}>Marcar como perdida</button>
              </div>
            </form>
          )}
        </div>

        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            salvar.mutate({
              titulo: f.titulo, plano_codigo: f.plano_codigo || null, ciclo: f.plano_codigo ? f.ciclo : null,
              valor_mensal_centavos: f.valor ? Math.round(Number(f.valor.replace(",", ".")) * 100) : null,
              maquinas: numOuNulo(f.maquinas), previsao_fechamento: f.previsao_fechamento || null,
              responsavel_id: f.responsavel_id || null, origem: f.origem,
            });
          }}
        >
          <div><label className="rotulo">Título</label><input className="campo" required minLength={2} {...campo("titulo")} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="rotulo">Plano</label>
              <select className="campo" {...campo("plano_codigo")}>
                <option value="">A definir</option>
                {(planos.data ?? []).map((p) => <option key={p.codigo} value={p.codigo}>{p.nome}</option>)}
              </select>
            </div>
            <div><label className="rotulo">Ciclo</label>
              <select className="campo" {...campo("ciclo")} disabled={!editar || !f.plano_codigo}><option value="mensal">Mensal</option><option value="anual">Anual</option></select>
            </div>
            <div><label className="rotulo">Valor mensal (R$)</label><input className="campo" inputMode="decimal" {...campo("valor")} /></div>
            <div><label className="rotulo">Máquinas</label><input type="number" min={0} className="campo" {...campo("maquinas")} /></div>
            <div><label className="rotulo">Previsão de fechamento</label><input type="date" className="campo" {...campo("previsao_fechamento")} /></div>
            <div><label className="rotulo">Responsável</label>
              <select className="campo" {...campo("responsavel_id")}>
                <option value="">Ninguém</option>
                {(responsaveis.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
              </select>
            </div>
            <div><label className="rotulo">Origem</label>
              <select className="campo" {...campo("origem")}>{ORIGENS.map((x) => <option key={x} value={x}>{ROTULO_ORIGEM_CRM[x]}</option>)}</select>
            </div>
          </div>
          {salvar.error && <Erro erro={salvar.error} />}
          {editar && (
            <div className="flex justify-between gap-2">
              <button type="button" className="text-xs text-folha-900/50 hover:text-rose-300" onClick={() => { if (confirm("Excluir esta oportunidade? O histórico da conta continua.")) excluir.mutate(); }}>Excluir</button>
              <button className="btn-primario" disabled={salvar.isPending}>Salvar</button>
            </div>
          )}
        </form>

        <div>
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-folha-900/60">Linha do tempo</h3>
          <LinhaDoTempo entidade="oportunidade" id={o.id} podeRegistrar={editar} />
        </div>
      </div>
    </Gaveta>
  );
}
