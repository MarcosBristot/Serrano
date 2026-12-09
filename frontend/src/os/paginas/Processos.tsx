/** Processos: modelos de trabalho que viram projeto com tarefas já atribuídas e com prazo. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowUp, Play, Plus, Trash2, Workflow, X } from "lucide-react";
import { useState } from "react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router-dom";

import { Cabecalho, Carregando, Erro, Selo, Vazio } from "../../componentes/ui";
import { api } from "../../lib/api";
import { useResponsaveis } from "../consultas";
import { useSessaoOs } from "../sessao";
import {
  CORES, COR_PROJETO, PRIORIDADES, ROTULO_PRIORIDADE, isoHoje,
  type Cor, type Etapa, type Modelo, type Prioridade, type ProjetoDetalhe, type ResumoModelo,
} from "../tarefas";

export default function Processos() {
  return (
    <Routes>
      <Route index element={<ListaProcessos />} />
      <Route path="novo" element={<EditorProcesso />} />
      <Route path=":id" element={<EditorProcesso />} />
    </Routes>
  );
}

const etapaVazia = (titulo = ""): Etapa => ({ titulo, descricao: null, responsavel_id: null, dias_prazo: null, prioridade: "media", itens: [] });

/** Exemplos para não começar do zero. */
const EXEMPLOS: { nome: string; descricao: string; cor: Cor; etapas: [string, number, string[]][] }[] = [
  {
    nome: "Implantação de cliente", cor: "ceu",
    descricao: "Do contrato assinado ao cliente usando o sistema sozinho.",
    etapas: [
      ["Reunião de início com o cliente", 0, ["Alinhar objetivos", "Definir contato principal"]],
      ["Criar a conta e os usuários", 2, ["Cadastrar a fazenda", "Convidar usuários"]],
      ["Cadastrar máquinas e talhões", 5, []],
      ["Treinamento da equipe do cliente", 10, ["Agendar data", "Enviar material"]],
      ["Acompanhamento de 30 dias", 30, ["Ligar para o cliente", "Registrar feedback"]],
    ],
  },
  {
    nome: "Fechamento do mês", cor: "trigo",
    descricao: "Rotina financeira mensal.",
    etapas: [
      ["Conferir recebimentos do mês", 0, []],
      ["Cobrar assinaturas em atraso", 1, []],
      ["Lançar despesas e notas", 2, []],
      ["Relatório do mês para os sócios", 5, []],
    ],
  },
  {
    nome: "Entrada de colaborador", cor: "violeta",
    descricao: "Primeiros dias de alguém novo no time.",
    etapas: [
      ["Criar acessos (e-mail, sistema, OS)", 0, []],
      ["Apresentar o produto e os clientes", 1, []],
      ["Definir as primeiras tarefas", 2, []],
      ["Conversa de 30 dias", 30, []],
    ],
  },
];

function ListaProcessos() {
  const { pode } = useSessaoOs();
  const navegar = useNavigate();
  const [iniciando, setIniciando] = useState<ResumoModelo | null>(null);
  const editar = pode("projetos", "editar");
  const lista = useQuery({ queryKey: ["os", "processos"], queryFn: () => api<ResumoModelo[]>("/os/processos", { params: { inativos: true } }) });
  return (
    <>
      <Cabecalho
        titulo="Processos"
        sub="O jeito Serrano de fazer as coisas que se repetem. Inicie um processo e o projeto nasce com as tarefas já distribuídas e com prazo."
        acoes={editar && <button className="btn-primario" onClick={() => navegar("novo")}><Plus size={16} /> Novo processo</button>}
      />
      {lista.isLoading ? <Carregando /> : lista.error ? <Erro erro={lista.error} /> : (lista.data ?? []).length === 0 ? (
        <div className="space-y-4">
          <Vazio titulo="Nenhum processo ainda" texto={editar ? "Crie do zero ou comece por um destes exemplos:" : "Quem edita projetos pode criar os processos do time."} />
          {editar && (
            <div className="grid gap-3 sm:grid-cols-3">
              {EXEMPLOS.map((e, i) => (
                <button key={e.nome} onClick={() => navegar(`novo?exemplo=${i}`)} className="cartao p-4 text-left hover:border-broto-400/40">
                  <div className="flex items-center gap-2 font-bold"><span className={`h-2.5 w-2.5 rounded-full ${COR_PROJETO[e.cor]}`} />{e.nome}</div>
                  <p className="mt-1 text-xs text-folha-900/60">{e.etapas.length} etapas · {e.descricao}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(lista.data ?? []).map((m) => (
            <div key={m.id} className={`cartao flex flex-col p-5 ${m.ativo ? "" : "opacity-60"}`}>
              <Link to={m.id} className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className={`h-3 w-3 shrink-0 rounded-full ${COR_PROJETO[m.cor]}`} />
                  <h2 className="truncate text-lg font-bold hover:underline">{m.nome}</h2>
                </div>
                {!m.ativo && <Selo>Desativado</Selo>}
              </Link>
              {m.descricao && <p className="mt-1 line-clamp-2 text-sm text-folha-900/60">{m.descricao}</p>}
              <div className="mt-3 flex-1 text-xs text-folha-900/55">
                {m.etapas} etapas · usado {m.usos}× {m.em_andamento > 0 && <span className="text-broto-300">· {m.em_andamento} em andamento</span>}
              </div>
              {editar && m.ativo && (
                <button className="btn-primario mt-4 w-full justify-center" onClick={() => setIniciando(m)}><Play size={15} /> Iniciar</button>
              )}
            </div>
          ))}
        </div>
      )}
      {iniciando && <Iniciar modelo={iniciando} aoFechar={() => setIniciando(null)} />}
    </>
  );
}

function Iniciar({ modelo, aoFechar }: { modelo: ResumoModelo; aoFechar: () => void }) {
  const qc = useQueryClient();
  const navegar = useNavigate();
  const responsaveis = useResponsaveis();
  const [nome, setNome] = useState(modelo.nome);
  const [responsavel, setResponsavel] = useState("");
  const [inicio, setInicio] = useState(isoHoje());
  const iniciar = useMutation({
    mutationFn: () => api<ProjetoDetalhe>(`/os/processos/${modelo.id}/iniciar`, {
      metodo: "POST", corpo: { nome, responsavel_id: responsavel || null, inicio },
    }),
    onSuccess: (p) => { qc.invalidateQueries({ queryKey: ["os"] }); navegar(`/projetos/${p.id}`); },
  });
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={aoFechar}>
      <form className="cartao w-full max-w-md space-y-4 bg-noite-900 p-6" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); iniciar.mutate(); }}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Iniciar “{modelo.nome}”</h2>
          <button type="button" onClick={aoFechar} aria-label="Fechar"><X size={18} /></button>
        </div>
        <p className="text-sm text-folha-900/60">Cria um projeto com {modelo.etapas} tarefas. Cada responsável recebe um aviso.</p>
        <div><label className="rotulo">Nome do projeto</label><input className="campo" required minLength={2} maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Implantação Fazenda Boa Vista" /></div>
        <div><label className="rotulo">Responsável pelo projeto</label>
          <select className="campo" value={responsavel} onChange={(e) => setResponsavel(e.target.value)}>
            <option value="">Eu</option>
            {(responsaveis.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
          </select>
          <p className="mt-1 text-xs text-folha-900/50">Fica também com as etapas que não têm responsável definido.</p>
        </div>
        <div><label className="rotulo">Começa em</label><input type="date" className="campo" required value={inicio} onChange={(e) => setInicio(e.target.value)} /></div>
        {iniciar.error && <Erro erro={iniciar.error} />}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button>
          <button className="btn-primario" disabled={iniciar.isPending}><Play size={15} /> Iniciar</button>
        </div>
      </form>
    </div>
  );
}

function EditorProcesso() {
  const { id } = useParams();
  const modelo = useQuery({ queryKey: ["os", "processo", id], queryFn: () => api<Modelo>(`/os/processos/${id}`), enabled: !!id });
  if (id && modelo.isLoading) return <Carregando />;
  if (id && (modelo.error || !modelo.data)) return <Erro erro={modelo.error} />;
  return <Formulario modelo={modelo.data} key={modelo.data?.id ?? "novo"} />;
}

function Formulario({ modelo }: { modelo?: Modelo }) {
  const qc = useQueryClient();
  const navegar = useNavigate();
  const { pode } = useSessaoOs();
  const responsaveis = useResponsaveis();
  const editar = pode("projetos", "editar");
  const exemplo = EXEMPLOS[Number(new URLSearchParams(location.search).get("exemplo") ?? -1)];
  const [nome, setNome] = useState(modelo?.nome ?? exemplo?.nome ?? "");
  const [descricao, setDescricao] = useState(modelo?.descricao ?? exemplo?.descricao ?? "");
  const [cor, setCor] = useState<Cor>(modelo?.cor ?? exemplo?.cor ?? "broto");
  const [ativo, setAtivo] = useState(modelo?.ativo ?? true);
  const [etapas, setEtapas] = useState<Etapa[]>(
    modelo?.etapas ?? exemplo?.etapas.map(([t, d, itens]) => ({ ...etapaVazia(t), dias_prazo: d, itens })) ?? [etapaVazia()],
  );
  const muda = (i: number, parcial: Partial<Etapa>) => setEtapas(etapas.map((e, j) => (j === i ? { ...e, ...parcial } : e)));
  const mover = (i: number, d: -1 | 1) => {
    const n = [...etapas];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    setEtapas(n);
  };
  const salvar = useMutation({
    mutationFn: () => {
      const corpo = {
        nome, descricao: descricao || null, cor, ativo,
        etapas: etapas.map((e) => ({ titulo: e.titulo, descricao: e.descricao || null, responsavel_id: e.responsavel_id || null, dias_prazo: e.dias_prazo, prioridade: e.prioridade, itens: e.itens.filter((x) => x.trim()) })),
      };
      return modelo ? api<Modelo>(`/os/processos/${modelo.id}`, { metodo: "PUT", corpo }) : api<Modelo>("/os/processos", { metodo: "POST", corpo });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["os"] }); navegar("/processos"); },
  });

  return (
    <form onSubmit={(e) => { e.preventDefault(); salvar.mutate(); }}>
      <Link to="/processos" className="mb-3 inline-flex items-center gap-1 text-sm text-folha-900/60 hover:text-folha-950"><ArrowLeft size={15} /> Processos</Link>
      <Cabecalho titulo={modelo ? modelo.nome : "Novo processo"} sub="Cada etapa vira uma tarefa quando o processo for iniciado." />
      <fieldset disabled={!editar} className="space-y-5">
        <div className="cartao grid gap-4 p-5 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="rotulo">Nome</label><input className="campo" required minLength={2} maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Implantação de cliente" /></div>
          <div className="sm:col-span-2"><label className="rotulo">Para que serve</label><textarea className="campo min-h-[60px]" maxLength={5000} value={descricao} onChange={(e) => setDescricao(e.target.value)} /></div>
          <div>
            <span className="rotulo">Cor</span>
            <div className="flex gap-2 py-1.5">
              {CORES.map((c) => <button key={c} type="button" aria-label={c} onClick={() => setCor(c)} className={`h-7 w-7 rounded-full ${COR_PROJETO[c]} ${cor === c ? "ring-2 ring-white ring-offset-2 ring-offset-noite-900" : "opacity-60"}`} />)}
            </div>
          </div>
          {modelo && (
            <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-broto-500" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} /> Ativo (aparece para iniciar)</label>
          )}
        </div>

        <div className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-folha-900/60"><Workflow size={15} /> Etapas</h3>
          {etapas.map((e, i) => (
            <div key={i} className="cartao p-4">
              <div className="flex items-start gap-3">
                <span className="mt-2 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/10 text-xs font-bold">{i + 1}</span>
                <div className="grid flex-1 gap-3 sm:grid-cols-3">
                  <input className="campo font-semibold sm:col-span-3" required minLength={2} maxLength={200} placeholder="O que precisa ser feito" value={e.titulo} onChange={(ev) => muda(i, { titulo: ev.target.value })} />
                  <select className="campo" value={e.responsavel_id ?? ""} onChange={(ev) => muda(i, { responsavel_id: ev.target.value || null })} aria-label="Responsável">
                    <option value="">Responsável do projeto</option>
                    {(responsaveis.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
                  </select>
                  <label className="flex items-center gap-2 text-xs text-folha-900/60">
                    <input type="number" min={0} max={365} className="campo !w-16" value={e.dias_prazo ?? ""} onChange={(ev) => muda(i, { dias_prazo: ev.target.value === "" ? null : Number(ev.target.value) })} aria-label="Prazo em dias" />
                    dias após o início
                  </label>
                  <select className="campo" value={e.prioridade} onChange={(ev) => muda(i, { prioridade: ev.target.value as Prioridade })} aria-label="Prioridade">
                    {PRIORIDADES.map((p) => <option key={p} value={p}>{ROTULO_PRIORIDADE[p]}</option>)}
                  </select>
                  <textarea
                    className="campo min-h-[38px] text-sm sm:col-span-3"
                    placeholder="Checklist: um item por linha (opcional)"
                    value={e.itens.join("\n")}
                    onChange={(ev) => muda(i, { itens: ev.target.value.split("\n") })}
                    rows={Math.max(1, e.itens.length)}
                  />
                </div>
                <div className="flex flex-col gap-1 text-folha-900/50">
                  <button type="button" disabled={i === 0} onClick={() => mover(i, -1)} aria-label="Subir" className="hover:text-folha-950 disabled:opacity-30"><ArrowUp size={15} /></button>
                  <button type="button" disabled={i === etapas.length - 1} onClick={() => mover(i, 1)} aria-label="Descer" className="hover:text-folha-950 disabled:opacity-30"><ArrowDown size={15} /></button>
                  <button type="button" disabled={etapas.length === 1} onClick={() => setEtapas(etapas.filter((_, j) => j !== i))} aria-label="Remover etapa" className="hover:text-rose-300 disabled:opacity-30"><Trash2 size={15} /></button>
                </div>
              </div>
            </div>
          ))}
          <button type="button" className="btn-secundario" onClick={() => setEtapas([...etapas, etapaVazia()])}><Plus size={15} /> Adicionar etapa</button>
        </div>
      </fieldset>
      {salvar.error && <div className="mt-4"><Erro erro={salvar.error} /></div>}
      {editar && (
        <div className="mt-5 flex justify-end gap-2">
          <Link to="/processos" className="btn-secundario">Cancelar</Link>
          <button className="btn-primario" disabled={salvar.isPending}>{modelo ? "Salvar processo" : "Criar processo"}</button>
        </div>
      )}
    </form>
  );
}
