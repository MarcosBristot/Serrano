/** Projetos: agrupam tarefas (implantação de um cliente, site novo, rotina financeira...). */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Check, Pencil, Plus, X } from "lucide-react";
import { useState } from "react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router-dom";

import { Cabecalho, Carregando, Erro, Selo, Vazio } from "../../componentes/ui";
import { api } from "../../lib/api";
import { data } from "../../lib/formato";
import { LinhaDoTempo } from "../componentes";
import { DocumentosDe } from "./Documentos";
import { useSessaoOs } from "../sessao";
import {
  CORES, COR_PROJETO, ROTULO_STATUS_PROJETO,
  type Cor, type Projeto, type ProjetoDetalhe, type StatusProjeto,
} from "../tarefas";
import { useResponsaveis } from "../consultas";
import { DetalheTarefa, ListaTarefas, NovaTarefaRapida, useTarefaAberta } from "./Tarefas";

export default function Projetos() {
  return (
    <Routes>
      <Route index element={<ListaProjetos />} />
      <Route path=":id" element={<DetalheProjeto />} />
    </Routes>
  );
}

const TOM_STATUS_PROJETO = { ativo: "ok", pausado: "atencao", concluido: "info", arquivado: "neutro" } as const;

function Progresso({ p }: { p: Projeto }) {
  const pct = p.tarefas_total ? Math.round((p.tarefas_feitas / p.tarefas_total) * 100) : 0;
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs text-folha-900/55">
        <span>{p.tarefas_feitas}/{p.tarefas_total} tarefas</span>
        <span>{pct}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className={`h-full ${COR_PROJETO[p.cor]}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

const nomesDe = (p: Projeto) => p.responsaveis.map((r) => r.nome).join(", ");

/** Escolha de uma ou mais pessoas: cada nome é um botão que liga e desliga. */
function EscolhaResponsaveis({ atuais, valor, aoMudar }: { atuais: Projeto["responsaveis"]; valor: string[]; aoMudar: (ids: string[]) => void }) {
  const responsaveis = useResponsaveis();
  const ativos = responsaveis.data ?? [];
  // Quem já estava no projeto e foi desativado ainda aparece, para poder ser retirado.
  const pessoas = [...ativos, ...atuais.filter((a) => !ativos.some((r) => r.id === a.id))];
  return (
    <fieldset className="sm:col-span-2">
      <legend className="rotulo">Responsáveis</legend>
      {responsaveis.error ? <Erro erro={responsaveis.error} /> : (
        <div className="flex flex-wrap gap-2">
          {pessoas.map((r) => {
            const marcado = valor.includes(r.id);
            return (
              <button
                key={r.id} type="button" aria-pressed={marcado}
                onClick={() => aoMudar(marcado ? valor.filter((x) => x !== r.id) : [...valor, r.id])}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${marcado ? "border-broto-400/60 bg-broto-400/15 font-semibold text-folha-950" : "border-white/10 text-folha-900/60 hover:border-white/25 hover:text-folha-950"}`}
              >
                {marcado && <Check size={14} />}{r.nome}
              </button>
            );
          })}
        </div>
      )}
      <p className="mt-1.5 text-xs text-folha-900/55">
        {valor.length === 0 ? "Escolha pelo menos uma pessoa." : "Toque nos nomes para marcar mais de uma pessoa. Quem entrar recebe um aviso."}
      </p>
    </fieldset>
  );
}

function ListaProjetos() {
  const { pode } = useSessaoOs();
  const [status, setStatus] = useState<StatusProjeto | "">("ativo");
  const [novo, setNovo] = useState(false);
  const projetos = useQuery({
    queryKey: ["os", "projetos", status || "todos"],
    queryFn: () => api<Projeto[]>("/os/projetos", { params: { status: status || undefined } }),
  });
  return (
    <>
      <Cabecalho
        titulo="Projetos"
        sub="Agrupe as tarefas de uma entrega: implantação de um cliente, site novo, rotina do financeiro."
        acoes={pode("projetos", "editar") && <button className="btn-primario" onClick={() => setNovo(true)}><Plus size={16} /> Novo projeto</button>}
      />
      {novo && <FormProjeto aoFechar={() => setNovo(false)} />}
      <div className="mb-4 flex max-w-full shrink-0 gap-1 overflow-x-auto rounded-xl [scrollbar-width:none] border border-white/10 bg-white/5 p-1 [&>*]:shrink-0 [&>*]:whitespace-nowrap sm:w-fit">
        {(["ativo", "pausado", "concluido", ""] as const).map((s) => (
          <button key={s || "todos"} onClick={() => setStatus(s)} className={`aba ${status === s ? "aba-ativa" : ""}`}>
            {s ? ROTULO_STATUS_PROJETO[s] : "Todos"}
          </button>
        ))}
      </div>
      {projetos.isLoading ? <Carregando /> : projetos.error ? <Erro erro={projetos.error} /> : (projetos.data ?? []).length === 0 ? (
        <Vazio titulo="Nenhum projeto aqui" texto="Crie um projeto para juntar as tarefas de uma mesma entrega." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(projetos.data ?? []).map((p) => (
            <Link key={p.id} to={p.id} className="cartao block p-5 transition hover:border-broto-400/40">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span className={`h-3 w-3 shrink-0 rounded-full ${COR_PROJETO[p.cor]}`} />
                  <h2 className="truncate text-lg font-bold">{p.nome}</h2>
                </div>
                {p.status !== "ativo" && <Selo tom={TOM_STATUS_PROJETO[p.status]}>{ROTULO_STATUS_PROJETO[p.status]}</Selo>}
              </div>
              {p.descricao && <p className="mt-1 line-clamp-2 text-sm text-folha-900/60">{p.descricao}</p>}
              <div className="mt-4"><Progresso p={p} /></div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-folha-900/55">
                <span>{nomesDe(p) || "sem responsável"}{p.conta_nome ? ` · ${p.conta_nome}` : ""}</span>
                <span className="flex items-center gap-2">
                  {p.tarefas_atrasadas > 0 && <span className="flex items-center gap-1 text-rose-300"><AlertTriangle size={12} />{p.tarefas_atrasadas}</span>}
                  {p.prazo && <span>até {data(p.prazo)}</span>}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

function FormProjeto({ projeto, aoFechar }: { projeto?: Projeto; aoFechar: () => void }) {
  const qc = useQueryClient();
  const navegar = useNavigate();
  const { eu } = useSessaoOs();
  const [pessoas, setPessoas] = useState<string[]>(projeto ? projeto.responsaveis.map((r) => r.id) : eu ? [eu.id] : []);
  const [f, setF] = useState({
    nome: projeto?.nome ?? "", descricao: projeto?.descricao ?? "", cor: (projeto?.cor ?? "broto") as Cor,
    prazo: projeto?.prazo ?? "", status: (projeto?.status ?? "ativo") as StatusProjeto,
  });
  const salvar = useMutation({
    mutationFn: () => {
      const corpo = { ...f, descricao: f.descricao || null, responsaveis_ids: pessoas, prazo: f.prazo || null };
      return projeto
        ? api<Projeto>(`/os/projetos/${projeto.id}`, { metodo: "PATCH", corpo })
        : api<Projeto>("/os/projetos", { metodo: "POST", corpo: { ...corpo, status: undefined } });
    },
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ["os"] });
      aoFechar();
      if (!projeto) navegar(p.id);
    },
  });
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  return (
    <form className="cartao mb-5 space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); salvar.mutate(); }}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">{projeto ? "Editar projeto" : "Novo projeto"}</h2>
        <button type="button" onClick={aoFechar} aria-label="Fechar" className="text-folha-900/60 hover:text-folha-950"><X size={18} /></button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="rotulo">Nome</label><input className="campo" required minLength={2} maxLength={120} placeholder="Ex.: Implantação Fazenda Boa Vista" {...campo("nome")} /></div>
        <div className="sm:col-span-2"><label className="rotulo">Descrição</label><textarea className="campo min-h-[70px]" maxLength={5000} {...campo("descricao")} /></div>
        <EscolhaResponsaveis atuais={projeto?.responsaveis ?? []} valor={pessoas} aoMudar={setPessoas} />
        <div><label className="rotulo">Prazo</label><input type="date" className="campo" {...campo("prazo")} /></div>
        <div>
          <span className="rotulo">Cor</span>
          <div className="flex gap-2 py-1.5">
            {CORES.map((c) => (
              <button key={c} type="button" aria-label={c} onClick={() => setF({ ...f, cor: c })} className={`h-7 w-7 rounded-full ${COR_PROJETO[c]} ${f.cor === c ? "ring-2 ring-white ring-offset-2 ring-offset-noite-900" : "opacity-60"}`} />
            ))}
          </div>
        </div>
        {projeto && (
          <div><label className="rotulo">Situação</label>
            <select className="campo" {...campo("status")}>
              {(Object.keys(ROTULO_STATUS_PROJETO) as StatusProjeto[]).map((s) => <option key={s} value={s}>{ROTULO_STATUS_PROJETO[s]}</option>)}
            </select>
          </div>
        )}
      </div>
      {salvar.error && <Erro erro={salvar.error} />}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button>
        <button className="btn-primario" disabled={salvar.isPending || pessoas.length === 0}>{projeto ? "Salvar" : "Criar projeto"}</button>
      </div>
    </form>
  );
}

function DetalheProjeto() {
  const { id = "" } = useParams();
  const { pode } = useSessaoOs();
  const [editando, setEditando] = useState(false);
  const { aberta, abrir } = useTarefaAberta();
  const projeto = useQuery({ queryKey: ["os", "projeto", id], queryFn: () => api<ProjetoDetalhe>(`/os/projetos/${id}`) });
  if (projeto.isLoading) return <Carregando />;
  if (projeto.error || !projeto.data) return <Erro erro={projeto.error} />;
  const p = projeto.data;
  return (
    <>
      <Link to="/projetos" className="mb-3 inline-flex items-center gap-1 text-sm text-folha-900/60 hover:text-folha-950"><ArrowLeft size={15} /> Projetos</Link>
      <Cabecalho
        titulo={p.nome}
        sub={[p.responsaveis.length > 0 && `${p.responsaveis.length > 1 ? "Responsáveis" : "Responsável"}: ${nomesDe(p)}`, p.conta_nome, p.prazo && `Prazo: ${data(p.prazo)}`].filter(Boolean).join(" · ")}
        acoes={<>
          <Selo tom={TOM_STATUS_PROJETO[p.status]}>{ROTULO_STATUS_PROJETO[p.status]}</Selo>
          {pode("projetos", "editar") && !editando && <button className="btn-secundario" onClick={() => setEditando(true)}><Pencil size={15} /> Editar</button>}
        </>}
      />
      {editando && <FormProjeto projeto={p} aoFechar={() => setEditando(false)} />}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          {p.descricao && <p className="whitespace-pre-wrap text-sm text-folha-900/70">{p.descricao}</p>}
          <div className="cartao p-4"><Progresso p={p} /></div>
          <NovaTarefaRapida padraoProjeto={p.id} padraoResponsavel={p.responsavel_id ?? ""} />
          {p.tarefas.length === 0 ? <Vazio titulo="Sem tarefas ainda" texto="Crie a primeira no campo acima." /> : <ListaTarefas tarefas={p.tarefas} aoAbrir={abrir} />}
          <DocumentosDe projetoId={p.id} />
        </div>
        <div className="cartao h-fit p-5">
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-folha-900/60">Histórico do projeto</h3>
          <LinhaDoTempo entidade="projeto" id={p.id} podeRegistrar={pode("projetos", "editar")} />
        </div>
      </div>
      {aberta && <DetalheTarefa id={aberta} aoFechar={() => abrir(null)} />}
    </>
  );
}
