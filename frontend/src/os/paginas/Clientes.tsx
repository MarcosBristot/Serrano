/** Clientes: lista de contas (leads e clientes) e a ficha completa de cada uma. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, Building2, Link2, Mail, MapPin, Pencil, Phone, Plus, Search, Star, Trash2, Tractor, X,
} from "lucide-react";
import { useState } from "react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router-dom";

import { Cabecalho, Carregando, Erro, Selo, Vazio } from "../../componentes/ui";
import { api } from "../../lib/api";
import { data, haQuanto } from "../../lib/formato";
import { ROTULO_STATUS_ASS, SUFIXO_CICLO, TOM_STATUS_ASS, type Assinatura } from "../assinaturas";
import { LinhaDoTempo } from "../componentes";
import {
  ESTAGIOS, ORIGENS, ROTULO_ESTAGIO, ROTULO_ETAPA, ROTULO_ORIGEM_CRM, TOM_ESTAGIO, numOuNulo, reais,
  type Conta, type Estagio, type Ficha, type OrgProduto, type Pessoa,
} from "../crm";
import { useResponsaveis } from "../consultas";
import { brl } from "../financeiro";
import { useSessaoOs } from "../sessao";
import { DocumentosDe } from "./Documentos";
import { TarefasDaConta } from "./Tarefas";

export default function Clientes() {
  return (
    <Routes>
      <Route index element={<ListaContas />} />
      <Route path=":id" element={<FichaConta />} />
    </Routes>
  );
}


// ------------------------------------------------------------------ lista
function ListaContas() {
  const { pode } = useSessaoOs();
  const [estagio, setEstagio] = useState<Estagio | "">("");
  const [busca, setBusca] = useState("");
  const [nova, setNova] = useState(false);
  const contas = useQuery({
    queryKey: ["os", "contas", estagio, busca],
    queryFn: () => api<Conta[]>("/os/contas", { params: { estagio: estagio || undefined, busca: busca.trim() || undefined } }),
    placeholderData: (anterior) => anterior,
  });

  return (
    <>
      <Cabecalho
        titulo="Clientes"
        sub="Leads e clientes num cadastro só: quem é, com quem falar, o que foi conversado e como usa o app."
        acoes={pode("clientes", "editar") && (
          <button className="btn-primario" onClick={() => setNova(true)}><Plus size={16} /> Nova conta</button>
        )}
      />
      {nova && <NovaConta aoFechar={() => setNova(false)} />}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex max-w-full shrink-0 gap-1 overflow-x-auto rounded-xl [scrollbar-width:none] border border-white/10 bg-white/5 p-1 [&>*]:shrink-0 [&>*]:whitespace-nowrap">
          {(["", ...ESTAGIOS] as const).map((e) => (
            <button key={e || "todos"} onClick={() => setEstagio(e)} className={`aba ${estagio === e ? "aba-ativa" : ""}`}>
              {e ? ROTULO_ESTAGIO[e] : "Todos"}
            </button>
          ))}
        </div>
        <label className="relative w-full sm:w-72">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-folha-900/40" />
          <input className="campo !pl-9" placeholder="Buscar nome, cidade, e-mail…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
      </div>
      {contas.isLoading ? <Carregando /> : contas.error ? <Erro erro={contas.error} /> : (contas.data ?? []).length === 0 ? (
        <Vazio titulo="Nenhuma conta aqui" texto="Cadastre um lead ou cliente. Os contatos do site entram sozinhos." />
      ) : (
        <div className="cartao overflow-x-auto">
          <table className="tabela w-full">
            <thead>
              <tr><th>Conta</th><th>Estágio</th><th className="hidden md:table-cell">Local</th><th className="hidden lg:table-cell">Responsável</th><th className="hidden sm:table-cell">Última interação</th></tr>
            </thead>
            <tbody>
              {(contas.data ?? []).map((c) => (
                <tr key={c.id} className="cursor-pointer hover:bg-white/5">
                  <td>
                    <Link to={c.id} className="block">
                      <div className="font-semibold">{c.nome}</div>
                      <div className="text-xs text-folha-900/55">
                        {[c.maquinas != null && `${c.maquinas} máquinas`, c.oportunidades_abertas ? `${c.oportunidades_abertas} oportunidade(s)` : null, c.organizacao_id && "usa o app"].filter(Boolean).join(" · ") || ROTULO_ORIGEM_CRM[c.origem]}
                      </div>
                    </Link>
                  </td>
                  <td><Selo tom={TOM_ESTAGIO[c.estagio]}>{ROTULO_ESTAGIO[c.estagio]}</Selo></td>
                  <td className="hidden md:table-cell text-sm">{[c.cidade, c.uf].filter(Boolean).join("/") || "—"}</td>
                  <td className="hidden lg:table-cell text-sm">{c.responsavel_nome ?? "—"}</td>
                  <td className="hidden sm:table-cell text-sm text-folha-900/60">{haQuanto(c.ultima_interacao_em ?? c.atualizado_em)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function NovaConta({ aoFechar }: { aoFechar: () => void }) {
  const qc = useQueryClient();
  const navegar = useNavigate();
  const [f, setF] = useState({ nome: "", telefone: "", email: "", cidade: "", uf: "", maquinas: "", estagio: "lead" as Estagio, origem: "indicacao" });
  const criar = useMutation({
    mutationFn: () => api<Conta>("/os/contas", { metodo: "POST", corpo: { ...f, maquinas: numOuNulo(f.maquinas) } }),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ["os", "contas"] });
      navegar(c.id);
    },
  });
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  return (
    <form className="cartao mb-5 space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); criar.mutate(); }}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Nova conta</h2>
        <button type="button" onClick={aoFechar} aria-label="Fechar" className="text-folha-900/60 hover:text-folha-950"><X size={18} /></button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="sm:col-span-2 lg:col-span-1"><label className="rotulo">Nome da fazenda ou empresa</label><input className="campo" required minLength={2} {...campo("nome")} /></div>
        <div><label className="rotulo">Telefone / WhatsApp</label><input className="campo" {...campo("telefone")} /></div>
        <div><label className="rotulo">E-mail</label><input type="email" className="campo" {...campo("email")} /></div>
        <div><label className="rotulo">Cidade</label><input className="campo" {...campo("cidade")} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="rotulo">UF</label><input className="campo uppercase" maxLength={2} {...campo("uf")} /></div>
          <div><label className="rotulo">Máquinas</label><input type="number" min={0} className="campo" {...campo("maquinas")} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="rotulo">Estágio</label>
            <select className="campo" {...campo("estagio")}>{ESTAGIOS.map((e) => <option key={e} value={e}>{ROTULO_ESTAGIO[e]}</option>)}</select>
          </div>
          <div><label className="rotulo">Origem</label>
            <select className="campo" {...campo("origem")}>{ORIGENS.map((o) => <option key={o} value={o}>{ROTULO_ORIGEM_CRM[o]}</option>)}</select>
          </div>
        </div>
      </div>
      {criar.error && <Erro erro={criar.error} />}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button>
        <button className="btn-primario" disabled={criar.isPending}>Cadastrar</button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ ficha
function FichaConta() {
  const { id = "" } = useParams();
  const { pode } = useSessaoOs();
  const editar = pode("clientes", "editar");
  const ficha = useQuery({ queryKey: ["os", "conta", id], queryFn: () => api<Ficha>(`/os/contas/${id}`) });
  const [editando, setEditando] = useState(false);

  if (ficha.isLoading) return <Carregando />;
  if (ficha.error || !ficha.data) return <Erro erro={ficha.error} />;
  const c = ficha.data;

  return (
    <>
      <Link to="/clientes" className="mb-3 inline-flex items-center gap-1 text-sm text-folha-900/60 hover:text-folha-950"><ArrowLeft size={15} /> Clientes</Link>
      <Cabecalho
        titulo={c.nome}
        sub={[c.cidade && `${c.cidade}${c.uf ? `/${c.uf}` : ""}`, `Origem: ${ROTULO_ORIGEM_CRM[c.origem]}`, c.responsavel_nome && `Responsável: ${c.responsavel_nome}`].filter(Boolean).join(" · ")}
        acoes={<div className="flex items-center gap-2">
          <Selo tom={TOM_ESTAGIO[c.estagio]}>{ROTULO_ESTAGIO[c.estagio]}</Selo>
          {editar && !editando && <button className="btn-secundario" onClick={() => setEditando(true)}><Pencil size={15} /> Editar</button>}
        </div>}
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5">
          {editando ? <EditarConta conta={c} aoFechar={() => setEditando(false)} /> : <DadosConta conta={c} />}
          <Pessoas conta={c} editar={editar} />
          {pode("comercial") && <OportunidadesDaConta conta={c} />}
          <TarefasDaConta contaId={c.id} />
          <DocumentosDe contaId={c.id} />
          {pode("assinaturas") && <AssinaturasDaConta contaId={c.id} />}
          <ProdutoDaConta conta={c} editar={editar} />
        </div>
        <div className="cartao h-fit p-5">
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-folha-900/60">Linha do tempo</h3>
          <LinhaDoTempo entidade="conta" id={c.id} podeRegistrar={editar || pode("comercial", "editar")} />
        </div>
      </div>
    </>
  );
}

function AssinaturasDaConta({ contaId }: { contaId: string }) {
  const { pode } = useSessaoOs();
  const lista = useQuery({
    queryKey: ["os", "assinaturas", "conta", contaId],
    queryFn: () => api<Assinatura[]>("/os/assinaturas", { params: { conta_id: contaId } }),
  });
  const itens = lista.data ?? [];
  return (
    <div className="cartao p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold uppercase tracking-wide text-folha-900/60">Assinatura</h3>
        {pode("assinaturas", "editar") && (
          <Link to={`/assinaturas?nova=1&conta=${contaId}`} className="btn-secundario !py-1"><Plus size={14} /> Nova</Link>
        )}
      </div>
      {lista.isLoading ? <Carregando /> : itens.length === 0 ? (
        <p className="text-sm text-folha-900/55">Sem assinatura cadastrada.</p>
      ) : (
        <ul className="space-y-2">
          {itens.map((a) => (
            <li key={a.id}>
              <Link to={`/assinaturas?a=${a.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm hover:bg-white/5">
                <span className="font-semibold">{a.plano} <span className="font-normal text-folha-900/60">· {brl(a.valor_centavos)}{SUFIXO_CICLO[a.ciclo]}</span></span>
                <span className="flex gap-1">
                  <Selo tom={TOM_STATUS_ASS[a.status]}>{ROTULO_STATUS_ASS[a.status]}</Selo>
                  {a.cobrancas_atrasadas > 0 && <Selo tom="alto">{brl(a.valor_atrasado)} atrasado</Selo>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Info({ icone: Icone, children }: { icone: typeof Phone; children: React.ReactNode }) {
  return <div className="flex items-center gap-2 text-sm"><Icone size={15} className="shrink-0 text-folha-900/45" /> <span className="min-w-0 break-words">{children}</span></div>;
}

function DadosConta({ conta: c }: { conta: Ficha }) {
  const doc = c.documento ? (c.documento.length === 14 ? `CNPJ ${c.documento}` : `CPF ${c.documento}`) : null;
  return (
    <div className="cartao grid gap-3 p-5 sm:grid-cols-2">
      <Info icone={Phone}>{c.telefone ?? "—"}</Info>
      <Info icone={Mail}>{c.email ?? "—"}</Info>
      <Info icone={MapPin}>{[c.cidade, c.uf].filter(Boolean).join("/") || "—"}</Info>
      <Info icone={Building2}>{doc ?? "Sem documento"}</Info>
      <Info icone={Tractor}>
        {[c.maquinas != null && `${c.maquinas} máquinas`, c.hectares != null && `${c.hectares.toLocaleString("pt-BR")} ha`].filter(Boolean).join(" · ") || "—"}
        {c.marcas.length > 0 && <span className="text-folha-900/55"> · {c.marcas.join(", ")}</span>}
      </Info>
      {c.observacoes && <p className="whitespace-pre-wrap text-sm text-folha-900/70 sm:col-span-2">{c.observacoes}</p>}
    </div>
  );
}

function EditarConta({ conta: c, aoFechar }: { conta: Ficha; aoFechar: () => void }) {
  const qc = useQueryClient();
  const responsaveis = useResponsaveis();
  const [f, setF] = useState({
    nome: c.nome, documento: c.documento ?? "", email: c.email ?? "", telefone: c.telefone ?? "", cidade: c.cidade ?? "",
    uf: c.uf ?? "", hectares: c.hectares?.toString() ?? "", maquinas: c.maquinas?.toString() ?? "", marcas: c.marcas.join(", "),
    estagio: c.estagio, origem: c.origem, observacoes: c.observacoes ?? "", responsavel_id: c.responsavel_id ?? "",
  });
  const salvar = useMutation({
    mutationFn: () => api<Conta>(`/os/contas/${c.id}`, {
      metodo: "PATCH",
      corpo: {
        ...f, hectares: numOuNulo(f.hectares), maquinas: numOuNulo(f.maquinas), responsavel_id: f.responsavel_id || null,
        marcas: f.marcas.split(",").map((m) => m.trim()).filter(Boolean),
      },
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["os"] });
      aoFechar();
    },
  });
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  return (
    <form className="cartao space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); salvar.mutate(); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="rotulo">Nome</label><input className="campo" required minLength={2} {...campo("nome")} /></div>
        <div><label className="rotulo">CPF ou CNPJ</label><input className="campo" {...campo("documento")} /></div>
        <div><label className="rotulo">Telefone / WhatsApp</label><input className="campo" {...campo("telefone")} /></div>
        <div><label className="rotulo">E-mail</label><input type="email" className="campo" {...campo("email")} /></div>
        <div className="grid grid-cols-[1fr_80px] gap-3">
          <div><label className="rotulo">Cidade</label><input className="campo" {...campo("cidade")} /></div>
          <div><label className="rotulo">UF</label><input className="campo uppercase" maxLength={2} {...campo("uf")} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="rotulo">Hectares</label><input type="number" min={0} className="campo" {...campo("hectares")} /></div>
          <div><label className="rotulo">Máquinas</label><input type="number" min={0} className="campo" {...campo("maquinas")} /></div>
        </div>
        <div><label className="rotulo">Marcas (separe por vírgula)</label><input className="campo" placeholder="John Deere, Case" {...campo("marcas")} /></div>
        <div><label className="rotulo">Estágio</label>
          <select className="campo" {...campo("estagio")}>{ESTAGIOS.map((e) => <option key={e} value={e}>{ROTULO_ESTAGIO[e]}</option>)}</select>
        </div>
        <div><label className="rotulo">Origem</label>
          <select className="campo" {...campo("origem")}>{ORIGENS.map((o) => <option key={o} value={o}>{ROTULO_ORIGEM_CRM[o]}</option>)}</select>
        </div>
        <div><label className="rotulo">Responsável</label>
          <select className="campo" {...campo("responsavel_id")}>
            <option value="">Ninguém</option>
            {(responsaveis.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
          </select>
        </div>
        <div className="sm:col-span-2"><label className="rotulo">Observações</label><textarea className="campo min-h-[80px]" maxLength={5000} {...campo("observacoes")} /></div>
      </div>
      {salvar.error && <Erro erro={salvar.error} />}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button>
        <button className="btn-primario" disabled={salvar.isPending}>Salvar</button>
      </div>
    </form>
  );
}

function Pessoas({ conta, editar }: { conta: Ficha; editar: boolean }) {
  const qc = useQueryClient();
  const [nova, setNova] = useState(false);
  const [f, setF] = useState({ nome: "", cargo: "", telefone: "", email: "" });
  const atualizar = () => qc.invalidateQueries({ queryKey: ["os", "conta", conta.id] });
  const criar = useMutation({
    mutationFn: () => api<Pessoa>(`/os/contas/${conta.id}/pessoas`, { metodo: "POST", corpo: { ...f, principal: conta.pessoas.length === 0 } }),
    onSuccess: () => { setF({ nome: "", cargo: "", telefone: "", email: "" }); setNova(false); atualizar(); },
  });
  const principal = useMutation({
    mutationFn: (id: string) => api(`/os/pessoas/${id}`, { metodo: "PATCH", corpo: { principal: true } }),
    onSuccess: atualizar,
  });
  const remover = useMutation({
    mutationFn: (id: string) => api(`/os/pessoas/${id}`, { metodo: "DELETE" }),
    onSuccess: atualizar,
  });
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });

  return (
    <div className="cartao p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold uppercase tracking-wide text-folha-900/60">Contatos</h3>
        {editar && !nova && <button className="btn-secundario !py-1" onClick={() => setNova(true)}><Plus size={14} /> Contato</button>}
      </div>
      {conta.pessoas.length === 0 && !nova && <p className="text-sm text-folha-900/50">Nenhum contato cadastrado.</p>}
      <ul className="divide-y divide-white/5">
        {conta.pessoas.map((p) => (
          <li key={p.id} className="flex items-start justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2 font-semibold">
                {p.nome} {p.principal && <Selo tom="ok">principal</Selo>}
              </div>
              <div className="text-xs text-folha-900/55">{[p.cargo, p.telefone, p.email].filter(Boolean).join(" · ") || "—"}</div>
            </div>
            {editar && (
              <div className="flex shrink-0 gap-1">
                {!p.principal && (
                  <button className="rounded-lg p-1.5 text-folha-900/50 hover:text-trigo-300" title="Tornar principal" onClick={() => principal.mutate(p.id)}><Star size={15} /></button>
                )}
                <button
                  className="rounded-lg p-1.5 text-folha-900/50 hover:text-rose-300" title="Remover contato"
                  onClick={() => { if (confirm(`Remover ${p.nome}?`)) remover.mutate(p.id); }}
                ><Trash2 size={15} /></button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {nova && (
        <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); criar.mutate(); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <input className="campo" placeholder="Nome" required minLength={2} {...campo("nome")} />
            <input className="campo" placeholder="Cargo (ex.: gerente, agrônomo)" {...campo("cargo")} />
            <input className="campo" placeholder="Telefone / WhatsApp" {...campo("telefone")} />
            <input className="campo" type="email" placeholder="E-mail" {...campo("email")} />
          </div>
          {criar.error && <Erro erro={criar.error} />}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secundario !py-1.5" onClick={() => setNova(false)}>Cancelar</button>
            <button className="btn-primario !py-1.5" disabled={criar.isPending}>Adicionar</button>
          </div>
        </form>
      )}
    </div>
  );
}

function OportunidadesDaConta({ conta }: { conta: Ficha }) {
  return (
    <div className="cartao p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold uppercase tracking-wide text-folha-900/60">Oportunidades</h3>
        <Link to={`/comercial?conta=${conta.id}`} className="text-sm font-semibold text-broto-300">Abrir no funil</Link>
      </div>
      {conta.oportunidades.length === 0 ? <p className="text-sm text-folha-900/50">Nenhuma oportunidade.</p> : (
        <ul className="divide-y divide-white/5">
          {conta.oportunidades.map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-3 py-2.5">
              <Link to={`/comercial?op=${o.id}`} className="min-w-0">
                <div className="font-semibold">{o.titulo}</div>
                <div className="text-xs text-folha-900/55">{[o.plano_nome, reais(o.valor_mensal_centavos) + "/mês", o.responsavel_nome].filter(Boolean).join(" · ")}</div>
              </Link>
              <Selo tom={o.etapa === "ganha" ? "ok" : o.etapa === "perdida" ? "alto" : "info"}>{ROTULO_ETAPA[o.etapa]}</Selo>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const ROTULO_STATUS: Record<string, string> = { trial: "Teste grátis", ativa: "Ativa", suspensa: "Suspensa", cancelada: "Cancelada" };

function ProdutoDaConta({ conta, editar }: { conta: Ficha; editar: boolean }) {
  const qc = useQueryClient();
  const [vinculando, setVinculando] = useState(false);
  const orgs = useQuery({
    queryKey: ["os", "produto", "organizacoes"],
    queryFn: () => api<OrgProduto[]>("/os/produto/organizacoes"),
    enabled: vinculando,
  });
  const vincular = useMutation({
    mutationFn: (organizacao_id: string | null) => api(`/os/contas/${conta.id}`, { metodo: "PATCH", corpo: { organizacao_id } }),
    onSuccess: () => { setVinculando(false); qc.invalidateQueries({ queryKey: ["os"] }); },
  });
  const p = conta.produto;

  return (
    <div className="cartao p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold uppercase tracking-wide text-folha-900/60">Uso do app</h3>
        {editar && !vinculando && (
          p ? <button className="text-xs text-folha-900/50 hover:text-rose-300" onClick={() => { if (confirm("Desvincular esta conta da fazenda no app?")) vincular.mutate(null); }}>Desvincular</button>
            : <button className="btn-secundario !py-1" onClick={() => setVinculando(true)}><Link2 size={14} /> Vincular fazenda do app</button>
        )}
      </div>
      {p ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Mini rotulo="Fazenda no app" valor={p.nome} />
          <Mini rotulo="Plano" valor={`${p.plano_nome ?? "—"}${p.status ? ` · ${ROTULO_STATUS[p.status] ?? p.status}` : ""}`} detalhe={p.fim ? `até ${data(p.fim)}` : undefined} />
          <Mini rotulo="Máquinas ativas" valor={String(p.maquinas_ativas)} />
          <Mini rotulo="Envios de dados" valor={String(p.envios)} detalhe={p.ultimo_envio_em ? `último ${haQuanto(p.ultimo_envio_em)}` : "nenhum ainda"} />
          <Mini rotulo="Alertas abertos" valor={String(p.alertas_abertos)} />
          <Mini rotulo="Usuários" valor={String(p.usuarios)} />
        </div>
      ) : vinculando ? (
        <div className="space-y-2">
          {orgs.isLoading ? <Carregando /> : orgs.error ? <Erro erro={orgs.error} /> : (
            <select className="campo" defaultValue="" onChange={(e) => e.target.value && vincular.mutate(e.target.value)}>
              <option value="">Escolha a fazenda cadastrada no app…</option>
              {(orgs.data ?? []).filter((o) => !o.conta_id).map((o) => (
                <option key={o.organizacao_id} value={o.organizacao_id}>{o.nome} · {o.plano_nome ?? "sem plano"} · {o.maquinas_ativas} máq.</option>
              ))}
            </select>
          )}
          {vincular.error && <Erro erro={vincular.error} />}
          <button className="text-xs text-folha-900/60" onClick={() => setVinculando(false)}>Cancelar</button>
        </div>
      ) : (
        <p className="text-sm text-folha-900/50">Ainda não vinculada a uma fazenda do app. Ao vincular, o plano e o uso aparecem aqui.</p>
      )}
    </div>
  );
}

function Mini({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <div className="text-xs text-folha-900/55">{rotulo}</div>
      <div className="font-semibold">{valor}</div>
      {detalhe && <div className="text-xs text-folha-900/45">{detalhe}</div>}
    </div>
  );
}
