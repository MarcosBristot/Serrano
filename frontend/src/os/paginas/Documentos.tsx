/** Documentos do time: arquivos com versões (contratos, propostas…) e páginas escritas no OS. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, ArrowLeft, Download, Eye, FilePlus2, FileText, Lock, Paperclip, Pencil, Search, Trash2, Upload, X,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Link, Route, Routes, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { Cabecalho, Carregando, Erro, Selo, Vazio } from "../../componentes/ui";
import { abrirArquivo, api, baixar, enviarFormulario } from "../../lib/api";
import { LinhaDoTempo } from "../componentes";
import {
  ICONE_PAGINA, LIMITE_MB, PASTAS, ROTULO_PASTA, dataBr, extensao, situacaoValidade, tamanho, visualizavel,
  type Documento, type DocumentoDetalhe, type ListaDocumentos, type Pasta,
} from "../documentos";
import { useSessaoOs } from "../sessao";

export default function Documentos() {
  return (
    <Routes>
      <Route index element={<ListaDocumentosPagina />} />
      <Route path=":id" element={<DetalheDocumento />} />
    </Routes>
  );
}

// ---------------------------------------------------------------- consultas de apoio
interface Opcao { id: string; nome: string }
function useOpcoes() {
  const { pode } = useSessaoOs();
  const contas = useQuery({ queryKey: ["os", "contas", "nomes"], queryFn: () => api<Opcao[]>("/os/contas"), enabled: pode("clientes"), staleTime: 60_000 });
  const projetos = useQuery({ queryKey: ["os", "projetos", "nomes"], queryFn: () => api<Opcao[]>("/os/projetos"), enabled: pode("projetos"), staleTime: 60_000 });
  return { contas: contas.data, projetos: projetos.data };
}

function SeloValidade({ validade }: { validade: string | null }) {
  const s = situacaoValidade(validade);
  if (!s || !validade) return null;
  if (s === "vencido") return <Selo tom="alto"><AlertTriangle size={11} /> Venceu {dataBr(validade)}</Selo>;
  if (s === "vencendo") return <Selo tom="atencao"><AlertTriangle size={11} /> Vence {dataBr(validade)}</Selo>;
  return <Selo>Válido até {dataBr(validade)}</Selo>;
}

function IconeDoc({ d }: { d: Pick<Documento, "tipo" | "nome_arquivo"> }) {
  if (d.tipo === "pagina") {
    return <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-400/15 text-sky-300"><ICONE_PAGINA size={18} /></span>;
  }
  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/5 text-[10px] font-bold tracking-wide text-folha-900/70 ring-1 ring-inset ring-white/10">
      {extensao(d.nome_arquivo) || <Paperclip size={16} />}
    </span>
  );
}

// ---------------------------------------------------------------- lista
function ListaDocumentosPagina() {
  const { pode } = useSessaoOs();
  const editar = pode("documentos", "editar");
  const [params, setParams] = useSearchParams();
  const pasta = (params.get("pasta") as Pasta | null) ?? null;
  const vencendo = params.get("vencendo") === "1";
  const [busca, setBusca] = useState("");
  const [formulario, setFormulario] = useState<"arquivo" | "pagina" | null>(params.get("enviar") === "1" && editar ? "arquivo" : null);
  const lista = useQuery({
    queryKey: ["os", "documentos", pasta, vencendo, busca],
    queryFn: () => api<ListaDocumentos>("/os/documentos", { params: { pasta: pasta ?? undefined, vencendo: vencendo || undefined, busca: busca.trim() || undefined } }),
  });
  const total = Object.values(lista.data?.pastas ?? {}).reduce((s, n) => s + (n ?? 0), 0);
  const filtrar = (p: Pasta | null, v = false) => setParams(Object.fromEntries([...(p ? [["pasta", p]] : []), ...(v ? [["vencendo", "1"]] : [])]));

  return (
    <>
      <Cabecalho
        titulo="Documentos"
        sub="Contratos, propostas, manuais e processos do time, num lugar só. Arquivos guardam todas as versões."
        acoes={editar && (
          <>
            <button className="btn-secundario" onClick={() => setFormulario("pagina")}><FilePlus2 size={16} /> Nova página</button>
            <button className="btn-primario" onClick={() => setFormulario("arquivo")}><Upload size={16} /> Enviar arquivo</button>
          </>
        )}
      />
      {formulario === "arquivo" && <FormEnvio padrao={{ pasta: pasta ?? "geral" }} aoFechar={() => setFormulario(null)} />}
      {formulario === "pagina" && <FormPagina pasta={pasta ?? "geral"} aoFechar={() => setFormulario(null)} />}

      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible" aria-label="Pastas">
          <BotaoPasta ativo={!pasta && !vencendo} onClick={() => filtrar(null)} rotulo="Todos" n={total} />
          {PASTAS.map((p) => (
            <BotaoPasta key={p.id} ativo={pasta === p.id} onClick={() => filtrar(p.id, vencendo)} rotulo={p.rotulo} icone={<p.icone size={15} />} n={lista.data?.pastas[p.id] ?? 0} />
          ))}
        </nav>
        <div className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-folha-900/40" />
              <input className="campo !pl-9" placeholder="Buscar por título, conteúdo ou nome do arquivo" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <button
              onClick={() => filtrar(pasta, !vencendo)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-inset ${vencendo ? "bg-trigo-400/15 text-trigo-300 ring-trigo-400/30" : "text-folha-900/70 ring-white/10 hover:bg-white/5"}`}
            >
              <AlertTriangle size={15} /> Vencendo em 30 dias
            </button>
          </div>
          {lista.isLoading ? <Carregando /> : lista.error ? <Erro erro={lista.error} /> : (lista.data?.itens ?? []).length === 0 ? (
            <Vazio
              titulo={busca || vencendo ? "Nada encontrado" : "Nenhum documento aqui"}
              texto={busca || vencendo ? undefined : "Envie um contrato ou escreva uma página, como o passo a passo de implantação de um cliente."}
            />
          ) : (
            <ListaDocs itens={lista.data?.itens ?? []} />
          )}
        </div>
      </div>
    </>
  );
}

function BotaoPasta({ ativo, onClick, rotulo, icone, n }: { ativo: boolean; onClick: () => void; rotulo: string; icone?: ReactNode; n: number }) {
  return (
    <button onClick={onClick} className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold ${ativo ? "bg-broto-500/15 text-broto-300" : "text-folha-900/70 hover:bg-white/5"}`}>
      {icone ?? <FileText size={15} />}
      <span className="flex-1 whitespace-nowrap">{rotulo}</span>
      {n > 0 && <span className="text-xs text-folha-900/45">{n}</span>}
    </button>
  );
}

export function ListaDocs({ itens, compacta = false }: { itens: Documento[]; compacta?: boolean }) {
  return (
    <ul className={compacta ? "space-y-1" : "cartao divide-y divide-white/5 overflow-hidden"}>
      {itens.map((d) => (
        <li key={d.id}>
          <Link to={`/documentos/${d.id}`} className={`flex items-center gap-3 hover:bg-white/[0.03] ${compacta ? "rounded-xl px-2 py-2" : "px-4 py-3"}`}>
            <IconeDoc d={d} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 font-semibold">
                <span className="truncate">{d.titulo}</span>
                {d.restrito && <Lock size={13} className="shrink-0 text-trigo-300" aria-label="Restrito" />}
              </span>
              <span className="flex flex-wrap gap-x-2 text-xs text-folha-900/55">
                {!compacta && <span>{ROTULO_PASTA[d.pasta]}</span>}
                {d.tipo === "arquivo" ? <span>{tamanho(d.tamanho)}{d.versao_atual > 1 && ` · versão ${d.versao_atual}`}</span> : <span>Página</span>}
                {!compacta && d.conta_nome && <span>· {d.conta_nome}</span>}
                {!compacta && d.projeto_nome && <span>· {d.projeto_nome}</span>}
                <span>· {d.atualizado_por_nome ?? d.criado_por_nome ?? "—"}, {dataBr(d.atualizado_em)}</span>
              </span>
            </span>
            <SeloValidade validade={d.validade} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- envio de arquivo
interface Padrao { pasta?: Pasta; conta_id?: string; projeto_id?: string }

function CamposComuns({ f, setF, so }: { f: Campos; setF: (f: Campos) => void; so?: boolean }) {
  const { contas, projetos } = useOpcoes();
  return (
    <>
      <div><label className="rotulo">Pasta</label>
        <select className="campo" disabled={so} value={f.pasta} onChange={(e) => setF({ ...f, pasta: e.target.value as Pasta })}>
          {PASTAS.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
        </select>
      </div>
      <div><label className="rotulo">Validade (opcional)</label>
        <input type="date" className="campo" value={f.validade} onChange={(e) => setF({ ...f, validade: e.target.value })} />
      </div>
      {contas && (
        <div><label className="rotulo">Cliente</label>
          <select className="campo" value={f.conta_id} onChange={(e) => setF({ ...f, conta_id: e.target.value })}>
            <option value="">Nenhum</option>
            {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
      )}
      {projetos && (
        <div><label className="rotulo">Projeto</label>
          <select className="campo" value={f.projeto_id} onChange={(e) => setF({ ...f, projeto_id: e.target.value })}>
            <option value="">Nenhum</option>
            {projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </div>
      )}
      <div className="sm:col-span-2"><label className="rotulo">Descrição</label>
        <input className="campo" maxLength={2000} placeholder="Do que se trata, para achar depois" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} />
      </div>
    </>
  );
}

interface Campos { titulo: string; pasta: Pasta; descricao: string; conta_id: string; projeto_id: string; validade: string; restrito: boolean }
const camposVazios = (p: Padrao = {}): Campos => ({
  titulo: "", pasta: p.pasta ?? "geral", descricao: "", conta_id: p.conta_id ?? "", projeto_id: p.projeto_id ?? "", validade: "", restrito: false,
});

function CaixaRestrito({ f, setF }: { f: Campos; setF: (f: Campos) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm sm:col-span-2">
      <input type="checkbox" className="h-4 w-4 accent-broto-500" checked={f.restrito} onChange={(e) => setF({ ...f, restrito: e.target.checked })} />
      <Lock size={14} className="text-trigo-300" /> Restrito: só eu e os administradores veem
    </label>
  );
}

export function FormEnvio({ padrao, aoFechar }: { padrao?: Padrao; aoFechar: () => void }) {
  const qc = useQueryClient();
  const navegar = useNavigate();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [f, setF] = useState<Campos>(camposVazios(padrao));
  const [progresso, setProgresso] = useState(0);
  const [arrastando, setArrastando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const grande = !!arquivo && arquivo.size > LIMITE_MB * 1024 ** 2;
  const enviar = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append("arquivo", arquivo!, arquivo!.name);
      for (const [k, v] of Object.entries(f)) if (v !== "" && v !== false) form.append(k, String(v));
      return enviarFormulario<DocumentoDetalhe>("/os/documentos/arquivos", form, setProgresso);
    },
    onSuccess: (d) => { qc.invalidateQueries({ queryKey: ["os", "documentos"] }); aoFechar(); if (!padrao?.conta_id && !padrao?.projeto_id) navegar(`/documentos/${d.id}`); },
  });
  const escolher = (a: File | undefined) => { if (a) { setArquivo(a); if (!f.titulo) setF({ ...f, titulo: a.name.replace(/\.[^.]+$/, "") }); } };
  return (
    <form className="cartao mb-5 space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); if (arquivo && !grande) enviar.mutate(); }}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Enviar arquivo</h2>
        <button type="button" onClick={aoFechar} aria-label="Fechar" className="text-folha-900/60 hover:text-folha-950"><X size={18} /></button>
      </div>
      <button
        type="button"
        onClick={() => entrada.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => { e.preventDefault(); setArrastando(false); escolher(e.dataTransfer.files[0]); }}
        className={`flex w-full flex-col items-center gap-1 rounded-2xl border-2 border-dashed px-4 py-6 text-sm ${arrastando ? "border-broto-400 bg-broto-500/10" : "border-white/15 hover:border-white/30"}`}
      >
        <Upload size={22} className="text-folha-900/50" />
        {arquivo ? (
          <span className="font-semibold">{arquivo.name} <span className="font-normal text-folha-900/55">· {tamanho(arquivo.size)}</span></span>
        ) : (
          <span><b>Clique para escolher</b> ou arraste o arquivo aqui</span>
        )}
        <span className="text-xs text-folha-900/50">PDF, Word, planilha, imagem… até {LIMITE_MB} MB</span>
      </button>
      <input ref={entrada} type="file" className="hidden" onChange={(e) => escolher(e.target.files?.[0])} />
      {grande && <p className="text-sm text-rose-300">Arquivo maior que {LIMITE_MB} MB.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="rotulo">Título</label>
          <input className="campo" required minLength={2} maxLength={200} placeholder="Ex.: Contrato Fazenda X 2027" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} />
        </div>
        <CamposComuns f={f} setF={setF} />
        <CaixaRestrito f={f} setF={setF} />
      </div>
      {enviar.isPending && (
        <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-2 bg-broto-500 transition-all" style={{ width: `${Math.round(progresso * 100)}%` }} /></div>
      )}
      {enviar.error && <Erro erro={enviar.error} />}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button>
        <button className="btn-primario" disabled={!arquivo || grande || enviar.isPending}>{enviar.isPending ? `Enviando ${Math.round(progresso * 100)}%` : "Enviar"}</button>
      </div>
    </form>
  );
}

function FormPagina({ pasta, aoFechar }: { pasta: Pasta; aoFechar: () => void }) {
  const qc = useQueryClient();
  const navegar = useNavigate();
  const [f, setF] = useState<Campos>(camposVazios({ pasta }));
  const criar = useMutation({
    mutationFn: () => api<DocumentoDetalhe>("/os/documentos/paginas", {
      metodo: "POST",
      corpo: { ...f, descricao: f.descricao || null, conta_id: f.conta_id || null, projeto_id: f.projeto_id || null, validade: f.validade || null, conteudo: "" },
    }),
    onSuccess: (d) => { qc.invalidateQueries({ queryKey: ["os", "documentos"] }); aoFechar(); navegar(`/documentos/${d.id}?editar=1`); },
  });
  return (
    <form className="cartao mb-5 space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); criar.mutate(); }}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Nova página</h2>
        <button type="button" onClick={aoFechar} aria-label="Fechar" className="text-folha-900/60 hover:text-folha-950"><X size={18} /></button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="rotulo">Título</label>
          <input className="campo" required minLength={2} maxLength={200} placeholder="Ex.: Como implantar um cliente novo" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} />
        </div>
        <CamposComuns f={f} setF={setF} />
        <CaixaRestrito f={f} setF={setF} />
      </div>
      {criar.error && <Erro erro={criar.error} />}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button>
        <button className="btn-primario" disabled={criar.isPending}>Criar e escrever</button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- detalhe
function DetalheDocumento() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const navegar = useNavigate();
  const qc = useQueryClient();
  const doc = useQuery({ queryKey: ["os", "documentos", "um", id], queryFn: () => api<DocumentoDetalhe>(`/os/documentos/${id}`) });
  const [editandoDados, setEditandoDados] = useState(false);
  const [erroArquivo, setErroArquivo] = useState<unknown>(null);
  const remover = useMutation({
    mutationFn: () => api(`/os/documentos/${id}`, { metodo: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["os", "documentos"] }); navegar("/documentos"); },
  });
  if (doc.isLoading) return <Carregando />;
  if (doc.error || !doc.data) return <Erro erro={doc.error} />;
  const d = doc.data;
  const abrir = (versao?: number) => {
    const nome = d.versoes.find((v) => v.numero === (versao ?? d.versao_atual))?.nome_arquivo ?? d.nome_arquivo ?? "arquivo";
    abrirArquivo(`/os/documentos/${d.id}/arquivo`, { versao, inline: true }, nome).catch(setErroArquivo);
  };
  const baixarVersao = (nome: string, versao?: number) => baixar(`/os/documentos/${d.id}/arquivo`, { versao }, nome).catch(setErroArquivo);

  return (
    <>
      <Link to="/documentos" className="mb-3 inline-flex items-center gap-1 text-sm text-folha-900/60 hover:text-folha-950"><ArrowLeft size={15} /> Documentos</Link>
      <Cabecalho
        titulo={d.titulo}
        sub={[ROTULO_PASTA[d.pasta], d.tipo === "pagina" ? "Página" : d.nome_arquivo, d.descricao].filter(Boolean).join(" · ")}
        acoes={<>
          {d.restrito && <Selo tom="atencao"><Lock size={11} /> Restrito</Selo>}
          <SeloValidade validade={d.validade} />
          {d.tipo === "arquivo" && visualizavel(d.content_type) && <button className="btn-secundario" onClick={() => abrir()}><Eye size={15} /> Abrir</button>}
          {d.tipo === "arquivo" && <button className="btn-primario" onClick={() => baixarVersao(d.nome_arquivo ?? "arquivo")}><Download size={15} /> Baixar</button>}
          {d.pode_editar && !editandoDados && <button className="btn-secundario" onClick={() => setEditandoDados(true)}><Pencil size={15} /> Dados</button>}
          {d.pode_remover && (
            <button className="btn-secundario !text-rose-300" aria-label="Excluir" onClick={() => { if (confirm(`Excluir “${d.titulo}”${d.tipo === "arquivo" ? " e todas as versões" : ""}? Não dá para desfazer.`)) remover.mutate(); }}>
              <Trash2 size={15} />
            </button>
          )}
        </>}
      />
      {(erroArquivo || remover.error) ? <div className="mb-4"><Erro erro={erroArquivo || remover.error} /></div> : null}
      {editandoDados && <EditarDados doc={d} aoFechar={() => setEditandoDados(false)} />}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          {d.tipo === "pagina"
            ? <Pagina doc={d} editando={params.get("editar") === "1"} setEditando={(v) => setParams(v ? { editar: "1" } : {})} />
            : <Versoes doc={d} abrir={abrir} baixar={baixarVersao} />}
        </div>
        <div className="space-y-4">
          <div className="cartao space-y-2 p-5 text-sm">
            <Linha rotulo="Cliente">{d.conta_id ? <Link className="text-broto-300 hover:underline" to={`/clientes/${d.conta_id}`}>{d.conta_nome}</Link> : "—"}</Linha>
            <Linha rotulo="Projeto">{d.projeto_id ? <Link className="text-broto-300 hover:underline" to={`/projetos/${d.projeto_id}`}>{d.projeto_nome}</Link> : "—"}</Linha>
            <Linha rotulo="Validade">{d.validade ? dataBr(d.validade) : "—"}</Linha>
            <Linha rotulo="Criado por">{d.criado_por_nome ?? "—"}, {dataBr(d.criado_em)}</Linha>
            <Linha rotulo="Atualizado">{d.atualizado_por_nome ?? "—"}, {dataBr(d.atualizado_em)}</Linha>
          </div>
          <div className="cartao p-5">
            <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-folha-900/60">Histórico</h3>
            <LinhaDoTempo entidade="documento" id={d.id} podeRegistrar={d.pode_editar} />
          </div>
        </div>
      </div>
    </>
  );
}

function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return <div className="flex justify-between gap-3"><span className="text-folha-900/55">{rotulo}</span><span className="truncate text-right">{children}</span></div>;
}

function EditarDados({ doc, aoFechar }: { doc: DocumentoDetalhe; aoFechar: () => void }) {
  const qc = useQueryClient();
  const { eu } = useSessaoOs();
  const [f, setF] = useState<Campos>({
    titulo: doc.titulo, pasta: doc.pasta, descricao: doc.descricao ?? "", conta_id: doc.conta_id ?? "",
    projeto_id: doc.projeto_id ?? "", validade: doc.validade ?? "", restrito: doc.restrito,
  });
  const podeRestringir = !!eu && (eu.papeis.includes("admin") || doc.criado_por === eu.id);
  const salvar = useMutation({
    mutationFn: () => api(`/os/documentos/${doc.id}`, {
      metodo: "PATCH",
      corpo: {
        titulo: f.titulo, pasta: f.pasta, descricao: f.descricao || null, conta_id: f.conta_id || null,
        projeto_id: f.projeto_id || null, validade: f.validade || null, ...(podeRestringir ? { restrito: f.restrito } : {}),
      },
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["os", "documentos"] }); qc.invalidateQueries({ queryKey: ["os", "historico"] }); aoFechar(); },
  });
  return (
    <form className="cartao mb-5 space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); salvar.mutate(); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="rotulo">Título</label>
          <input className="campo" required minLength={2} maxLength={200} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} />
        </div>
        <CamposComuns f={f} setF={setF} />
        {podeRestringir && <CaixaRestrito f={f} setF={setF} />}
      </div>
      {salvar.error && <Erro erro={salvar.error} />}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button>
        <button className="btn-primario" disabled={salvar.isPending}>Salvar</button>
      </div>
    </form>
  );
}

function Versoes({ doc, abrir, baixar: baixarV }: { doc: DocumentoDetalhe; abrir: (v?: number) => void; baixar: (nome: string, v?: number) => void }) {
  const qc = useQueryClient();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [nota, setNota] = useState("");
  const [progresso, setProgresso] = useState(0);
  const entrada = useRef<HTMLInputElement>(null);
  const enviar = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append("arquivo", arquivo!, arquivo!.name);
      if (nota.trim()) form.append("nota", nota.trim());
      return enviarFormulario(`/os/documentos/${doc.id}/versoes`, form, setProgresso);
    },
    onSuccess: () => { setArquivo(null); setNota(""); qc.invalidateQueries({ queryKey: ["os", "documentos"] }); qc.invalidateQueries({ queryKey: ["os", "historico"] }); },
  });
  const ver = visualizavel(doc.content_type);
  return (
    <div className="cartao p-5">
      <h2 className="mb-3 font-bold">Versões</h2>
      <ul className="divide-y divide-white/5">
        {doc.versoes.map((v) => (
          <li key={v.numero} className="flex flex-wrap items-center gap-3 py-3">
            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-sm font-bold ${v.numero === doc.versao_atual ? "bg-broto-500/15 text-broto-300" : "bg-white/5 text-folha-900/60"}`}>v{v.numero}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{v.nome_arquivo}</span>
              <span className="text-xs text-folha-900/55">{tamanho(v.tamanho)} · {v.enviado_por_nome ?? "—"}, {new Date(v.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
              {v.nota && <span className="block text-sm text-folha-900/75">{v.nota}</span>}
            </span>
            {ver && v.content_type === doc.content_type && <button className="btn-secundario !px-2 !py-1.5" aria-label={`Abrir versão ${v.numero}`} onClick={() => abrir(v.numero)}><Eye size={15} /></button>}
            <button className="btn-secundario !px-2 !py-1.5" aria-label={`Baixar versão ${v.numero}`} onClick={() => baixarV(v.nome_arquivo, v.numero)}><Download size={15} /></button>
          </li>
        ))}
      </ul>
      {doc.pode_editar && (
        <form className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4" onSubmit={(e) => { e.preventDefault(); if (arquivo) enviar.mutate(); }}>
          <input ref={entrada} type="file" className="hidden" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
          <button type="button" className="btn-secundario" onClick={() => entrada.current?.click()}>
            <Upload size={15} /> {arquivo ? <span className="max-w-[180px] truncate">{arquivo.name}</span> : "Nova versão"}
          </button>
          {arquivo && (
            <>
              <input className="campo min-w-[200px] flex-1" maxLength={500} placeholder="O que mudou (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} />
              <button className="btn-primario" disabled={enviar.isPending || arquivo.size > LIMITE_MB * 1024 ** 2}>
                {enviar.isPending ? `Enviando ${Math.round(progresso * 100)}%` : "Enviar versão"}
              </button>
            </>
          )}
          {arquivo && arquivo.size > LIMITE_MB * 1024 ** 2 && <p className="w-full text-sm text-rose-300">Arquivo maior que {LIMITE_MB} MB.</p>}
          {enviar.error && <div className="w-full"><Erro erro={enviar.error} /></div>}
        </form>
      )}
    </div>
  );
}

function Pagina({ doc, editando, setEditando }: { doc: DocumentoDetalhe; editando: boolean; setEditando: (v: boolean) => void }) {
  const qc = useQueryClient();
  const [texto, setTexto] = useState(doc.conteudo ?? "");
  const salvar = useMutation({
    mutationFn: () => api(`/os/documentos/${doc.id}`, { metodo: "PATCH", corpo: { conteudo: texto } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["os", "documentos"] }); qc.invalidateQueries({ queryKey: ["os", "historico"] }); setEditando(false); },
  });
  if (editando && doc.pode_editar) {
    return (
      <div className="cartao space-y-3 p-5">
        <textarea
          className="campo min-h-[420px] font-mono text-sm leading-relaxed"
          maxLength={200_000}
          autoFocus
          placeholder={"# Título de seção\n\nTexto normal. **Negrito** para destacar.\n\n- Um item\n- Outro item\n\n1. Primeiro passo\n2. Segundo passo"}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <p className="text-xs text-folha-900/50"># no começo da linha vira título, - vira lista, 1. vira lista numerada, **texto** fica em negrito. Links começando com https:// ficam clicáveis.</p>
        {salvar.error && <Erro erro={salvar.error} />}
        <div className="flex justify-end gap-2">
          <button className="btn-secundario" onClick={() => { setTexto(doc.conteudo ?? ""); setEditando(false); }}>Cancelar</button>
          <button className="btn-primario" disabled={salvar.isPending} onClick={() => salvar.mutate()}>Salvar página</button>
        </div>
      </div>
    );
  }
  return (
    <div className="cartao p-6">
      {doc.pode_editar && (
        <div className="-mt-2 mb-2 flex justify-end">
          <button className="btn-secundario !py-1.5 text-sm" onClick={() => setEditando(true)}><Pencil size={14} /> Editar página</button>
        </div>
      )}
      {(doc.conteudo ?? "").trim() ? <TextoFormatado texto={doc.conteudo ?? ""} /> : <p className="text-sm text-folha-900/55">Página em branco.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- texto com formatação simples (sem HTML)
function Inline({ texto }: { texto: string }) {
  const partes = texto.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s)]+)/g);
  return (
    <>
      {partes.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") && p.length > 4 ? <strong key={i}>{p.slice(2, -2)}</strong>
          : /^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noreferrer noopener" className="text-broto-300 underline">{p}</a>
          : p,
      )}
    </>
  );
}

export function TextoFormatado({ texto }: { texto: string }) {
  const blocos: ReactNode[] = [];
  const linhas = texto.replace(/\r/g, "").split("\n");
  let lista: { numerada: boolean; itens: string[] } | null = null;
  let paragrafo: string[] = [];
  const fecharParagrafo = () => {
    if (paragrafo.length) blocos.push(<p key={blocos.length} className="my-3 whitespace-pre-wrap leading-relaxed text-folha-900/85"><Inline texto={paragrafo.join("\n")} /></p>);
    paragrafo = [];
  };
  const fecharLista = () => {
    if (!lista) return;
    const Tag = lista.numerada ? "ol" : "ul";
    blocos.push(
      <Tag key={blocos.length} className={`my-3 space-y-1 pl-6 text-folha-900/85 ${lista.numerada ? "list-decimal" : "list-disc"}`}>
        {lista.itens.map((it, i) => <li key={i}><Inline texto={it} /></li>)}
      </Tag>,
    );
    lista = null;
  };
  for (const linha of linhas) {
    const titulo = linha.match(/^(#{1,3})\s+(.*)$/);
    const item = linha.match(/^\s*[-*]\s+(.*)$/);
    const num = linha.match(/^\s*\d+[.)]\s+(.*)$/);
    if (titulo) {
      fecharParagrafo(); fecharLista();
      const n = titulo[1].length;
      const cls = n === 1 ? "mt-6 mb-2 text-xl font-extrabold" : n === 2 ? "mt-5 mb-2 text-lg font-bold" : "mt-4 mb-1 font-bold";
      blocos.push(<h3 key={blocos.length} className={`${cls} text-folha-950 first:mt-0`}><Inline texto={titulo[2]} /></h3>);
    } else if (item || num) {
      fecharParagrafo();
      const numerada = !!num;
      if (lista && lista.numerada !== numerada) fecharLista();
      lista ??= { numerada, itens: [] };
      lista.itens.push((item ?? num)![1]);
    } else if (!linha.trim()) {
      fecharParagrafo(); fecharLista();
    } else {
      fecharLista();
      paragrafo.push(linha);
    }
  }
  fecharParagrafo(); fecharLista();
  return <div className="max-w-3xl">{blocos}</div>;
}

// ---------------------------------------------------------------- na ficha do cliente / projeto
export function DocumentosDe({ contaId, projetoId }: { contaId?: string; projetoId?: string }) {
  const { pode } = useSessaoOs();
  const [enviando, setEnviando] = useState(false);
  const lista = useQuery({
    queryKey: ["os", "documentos", "de", contaId, projetoId],
    queryFn: () => api<ListaDocumentos>("/os/documentos", { params: { conta_id: contaId, projeto_id: projetoId } }),
    enabled: pode("documentos"),
  });
  if (!pode("documentos")) return null;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold uppercase tracking-wide text-folha-900/60">Documentos</h3>
        {pode("documentos", "editar") && !enviando && (
          <button className="btn-secundario !py-1.5 text-sm" onClick={() => setEnviando(true)}><Paperclip size={14} /> Anexar</button>
        )}
      </div>
      {enviando && <FormEnvio padrao={{ conta_id: contaId, projeto_id: projetoId, pasta: contaId ? "contratos" : "geral" }} aoFechar={() => setEnviando(false)} />}
      {lista.isLoading ? <Carregando /> : (lista.data?.itens ?? []).length === 0 ? (
        !enviando && <p className="text-sm text-folha-900/50">Nenhum documento ligado ainda.</p>
      ) : (
        <div className="cartao p-2"><ListaDocs itens={lista.data?.itens ?? []} compacta /></div>
      )}
    </div>
  );
}
