/** Reuniões do time: pauta, ata e encaminhamentos (cada decisão vira tarefa de alguém). */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarPlus, Clock, MapPin, Plus, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { Cabecalho, Carregando, Erro, Selo, Vazio } from "../../componentes/ui";
import { api } from "../../lib/api";
import { useResponsaveis } from "../consultas";
import { useSessaoOs } from "../sessao";
import {
  PRIORIDADES, ROTULO_PRIORIDADE, horaCurta, paraCampoDataHora,
  type Prioridade, type Reuniao, type ReuniaoDetalhe,
} from "../tarefas";
import { DetalheTarefa, ListaTarefas, useTarefaAberta } from "./Tarefas";

export default function Reunioes() {
  return (
    <Routes>
      <Route index element={<ListaReunioes />} />
      <Route path=":id" element={<DetalheReuniao />} />
    </Routes>
  );
}

const dataLonga = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" }).replace(".", "");

function ListaReunioes() {
  const [minhas, setMinhas] = useState(true);
  const [params] = useSearchParams();
  const [nova, setNova] = useState(params.get("nova") === "1");
  const reunioes = useQuery({
    queryKey: ["os", "reunioes", minhas],
    queryFn: () => api<Reuniao[]>("/os/reunioes", { params: { minhas } }),
  });
  const agora = Date.now();
  const proximas = (reunioes.data ?? []).filter((r) => new Date(r.inicio).getTime() + r.duracao_min * 60_000 >= agora).reverse();
  const passadas = (reunioes.data ?? []).filter((r) => new Date(r.inicio).getTime() + r.duracao_min * 60_000 < agora);
  return (
    <>
      <Cabecalho
        titulo="Reuniões"
        sub="Marque, registre a ata e transforme cada decisão em tarefa de alguém. Os participantes são avisados."
        acoes={<button className="btn-primario" onClick={() => setNova(true)}><CalendarPlus size={16} /> Nova reunião</button>}
      />
      {nova && <FormReuniao aoFechar={() => setNova(false)} />}
      <div className="mb-4 flex max-w-full shrink-0 gap-1 overflow-x-auto rounded-xl [scrollbar-width:none] border border-white/10 bg-white/5 p-1 [&>*]:shrink-0 [&>*]:whitespace-nowrap sm:w-fit">
        <button onClick={() => setMinhas(true)} className={`aba ${minhas ? "aba-ativa" : ""}`}>Que participo</button>
        <button onClick={() => setMinhas(false)} className={`aba ${!minhas ? "aba-ativa" : ""}`}>Todas</button>
      </div>
      {reunioes.isLoading ? <Carregando /> : reunioes.error ? <Erro erro={reunioes.error} /> : (reunioes.data ?? []).length === 0 ? (
        <Vazio titulo="Nenhuma reunião" texto="Marque a primeira, como a reunião semanal do time." />
      ) : (
        <div className="space-y-6">
          {proximas.length > 0 && <Grupo titulo="Próximas" itens={proximas} />}
          {passadas.length > 0 && <Grupo titulo="Anteriores" itens={passadas} />}
        </div>
      )}
    </>
  );
}

function Grupo({ titulo, itens }: { titulo: string; itens: Reuniao[] }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-folha-900/55">{titulo} <span className="font-normal text-folha-900/40">{itens.length}</span></h3>
      <div className="cartao divide-y divide-white/5">
        {itens.map((r) => (
          <Link key={r.id} to={r.id} className="flex items-center gap-4 px-4 py-3 hover:bg-white/[0.03]">
            <div className="w-16 shrink-0 text-center">
              <div className="text-xs uppercase text-folha-900/55">{dataLonga(r.inicio).split(" ")[0]}</div>
              <div className="text-lg font-extrabold leading-tight">{new Date(r.inicio).getDate()}</div>
              <div className="text-xs text-folha-900/55">{horaCurta(r.inicio)}</div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{r.titulo}</div>
              <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-folha-900/55">
                <span className="flex items-center gap-1"><Users size={12} />{r.participantes_nomes.join(", ")}</span>
                {r.conta_nome && <span>{r.conta_nome}</span>}
                {r.projeto_nome && <span>{r.projeto_nome}</span>}
              </div>
            </div>
            <div className="hidden shrink-0 text-right text-xs sm:block">
              {r.ata ? <Selo tom="ok">Ata registrada</Selo> : new Date(r.inicio).getTime() < Date.now() ? <Selo tom="atencao">Sem ata</Selo> : null}
              {r.encaminhamentos > 0 && <div className="mt-1 text-folha-900/55">{r.encaminhamentos_feitos}/{r.encaminhamentos} encaminhamentos</div>}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

function SeletorPessoas({ valor, aoMudar }: { valor: string[]; aoMudar: (v: string[]) => void }) {
  const time = useResponsaveis();
  return (
    <div className="flex flex-wrap gap-1.5">
      {(time.data ?? []).map((p) => {
        const sim = valor.includes(p.id);
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => aoMudar(sim ? valor.filter((x) => x !== p.id) : [...valor, p.id])}
            className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${sim ? "bg-broto-500/25 text-broto-100 ring-broto-400/50" : "text-folha-900/60 ring-white/10 hover:text-folha-950"}`}
          >
            {p.nome}
          </button>
        );
      })}
    </div>
  );
}

function proximaHoraCheia() {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return paraCampoDataHora(d.toISOString());
}

function FormReuniao({ reuniao, aoFechar }: { reuniao?: ReuniaoDetalhe; aoFechar: () => void }) {
  const qc = useQueryClient();
  const navegar = useNavigate();
  const { eu } = useSessaoOs();
  const [f, setF] = useState({
    titulo: reuniao?.titulo ?? "",
    inicio: reuniao ? paraCampoDataHora(reuniao.inicio) : proximaHoraCheia(),
    duracao_min: reuniao?.duracao_min ?? 60,
    local: reuniao?.local ?? "",
    pauta: reuniao?.pauta ?? "",
    participantes: reuniao?.participantes ?? (eu ? [eu.id] : []),
  });
  const salvar = useMutation({
    mutationFn: () => {
      const corpo = { ...f, inicio: new Date(f.inicio).toISOString(), local: f.local || null, pauta: f.pauta || null };
      return reuniao
        ? api<ReuniaoDetalhe>(`/os/reunioes/${reuniao.id}`, { metodo: "PATCH", corpo })
        : api<ReuniaoDetalhe>("/os/reunioes", { metodo: "POST", corpo });
    },
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["os"] }); aoFechar(); if (!reuniao) navegar(r.id); },
  });
  return (
    <form className="cartao mb-5 space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); salvar.mutate(); }}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">{reuniao ? "Editar reunião" : "Nova reunião"}</h2>
        <button type="button" onClick={aoFechar} aria-label="Fechar" className="text-folha-900/60 hover:text-folha-950"><X size={18} /></button>
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_200px_120px]">
        <div><label className="rotulo">Assunto</label><input className="campo" required minLength={2} maxLength={160} placeholder="Ex.: Reunião semanal do time" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></div>
        <div><label className="rotulo">Quando</label><input type="datetime-local" className="campo" required value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} /></div>
        <div><label className="rotulo">Duração</label>
          <select className="campo" value={f.duracao_min} onChange={(e) => setF({ ...f, duracao_min: Number(e.target.value) })}>
            {[15, 30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} h`.replace(".5", ",5")}</option>)}
          </select>
        </div>
        <div className="sm:col-span-3"><label className="rotulo">Local ou link</label><input className="campo" maxLength={300} placeholder="Ex.: escritório, Google Meet…" value={f.local} onChange={(e) => setF({ ...f, local: e.target.value })} /></div>
        <div className="sm:col-span-3"><span className="rotulo">Participantes</span><SeletorPessoas valor={f.participantes} aoMudar={(participantes) => setF({ ...f, participantes })} /></div>
        <div className="sm:col-span-3"><label className="rotulo">Pauta</label><textarea className="campo min-h-[80px]" maxLength={10000} placeholder="O que vai ser discutido" value={f.pauta} onChange={(e) => setF({ ...f, pauta: e.target.value })} /></div>
      </div>
      {salvar.error && <Erro erro={salvar.error} />}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button>
        <button className="btn-primario" disabled={salvar.isPending}>{reuniao ? "Salvar" : "Marcar reunião"}</button>
      </div>
    </form>
  );
}

function DetalheReuniao() {
  const { id = "" } = useParams();
  const qc = useQueryClient();
  const navegar = useNavigate();
  const { pode, eu } = useSessaoOs();
  const time = useResponsaveis();
  const { aberta, abrir } = useTarefaAberta();
  const [editando, setEditando] = useState(false);
  const [ata, setAta] = useState("");
  const [enc, setEnc] = useState({ titulo: "", responsavel_id: "", prazo: "", prioridade: "media" as Prioridade });
  const chave = ["os", "reuniao", id];
  const reuniao = useQuery({ queryKey: chave, queryFn: () => api<ReuniaoDetalhe>(`/os/reunioes/${id}`) });
  useEffect(() => { if (reuniao.data) setAta(reuniao.data.ata ?? ""); }, [reuniao.data?.id, reuniao.data?.atualizado_em]);

  const salvarAta = useMutation({
    mutationFn: () => api<ReuniaoDetalhe>(`/os/reunioes/${id}`, { metodo: "PATCH", corpo: { ata: ata || null } }),
    onSuccess: (r) => { qc.setQueryData(chave, r); qc.invalidateQueries({ queryKey: ["os", "reunioes"] }); },
  });
  const encaminhar = useMutation({
    mutationFn: () => api(`/os/reunioes/${id}/encaminhamentos`, {
      metodo: "POST", corpo: { ...enc, responsavel_id: enc.responsavel_id || null, prazo: enc.prazo || null },
    }),
    onSuccess: () => { setEnc({ ...enc, titulo: "" }); qc.invalidateQueries({ queryKey: ["os"] }); },
  });
  const excluir = useMutation({
    mutationFn: () => api(`/os/reunioes/${id}`, { metodo: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["os"] }); navegar("/reunioes"); },
  });

  if (reuniao.isLoading) return <Carregando />;
  if (reuniao.error || !reuniao.data) return <Erro erro={reuniao.error} />;
  const r = reuniao.data;
  const ed = r.pode_editar;
  const inicio = new Date(r.inicio);
  const fim = new Date(inicio.getTime() + r.duracao_min * 60_000);

  return (
    <>
      <Link to="/reunioes" className="mb-3 inline-flex items-center gap-1 text-sm text-folha-900/60 hover:text-folha-950"><ArrowLeft size={15} /> Reuniões</Link>
      <Cabecalho
        titulo={r.titulo}
        sub={`Marcada por ${r.criado_por_nome ?? "—"}`}
        acoes={ed && !editando && <button className="btn-secundario" onClick={() => setEditando(true)}>Editar</button>}
      />
      {editando && <FormReuniao reuniao={r} aoFechar={() => setEditando(false)} />}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <div className="cartao p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wide text-folha-900/60">Ata</h3>
              {r.ata && ata === r.ata && <Selo tom="ok">Salva</Selo>}
            </div>
            <textarea
              className="campo mt-2 min-h-[200px]"
              disabled={!ed}
              maxLength={50000}
              placeholder={ed ? "O que foi falado e decidido. As tarefas que saírem daqui, registre em Encaminhamentos abaixo." : "Ainda sem ata."}
              value={ata}
              onChange={(e) => setAta(e.target.value)}
            />
            {ed && (
              <div className="mt-2 flex justify-end">
                <button className="btn-primario !py-1.5" disabled={salvarAta.isPending || ata === (r.ata ?? "")} onClick={() => salvarAta.mutate()}>Salvar ata</button>
              </div>
            )}
            {salvarAta.error && <Erro erro={salvarAta.error} />}
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-bold uppercase tracking-wide text-folha-900/60">
              Encaminhamentos {r.encaminhamentos > 0 && <span className="font-normal normal-case text-folha-900/50">· {r.encaminhamentos_feitos}/{r.encaminhamentos} concluídos</span>}
            </h3>
            {ed && (
              <form className="cartao flex flex-col gap-2 p-3 md:flex-row md:flex-wrap md:items-center" onSubmit={(e) => { e.preventDefault(); if (enc.titulo.trim().length >= 2) encaminhar.mutate(); }}>
                <input className="campo !py-1.5 md:min-w-[240px] md:flex-1" placeholder="Quem faz o quê… ex.: Revisar a proposta da Fazenda X" maxLength={200} value={enc.titulo} onChange={(e) => setEnc({ ...enc, titulo: e.target.value })} />
                <select className="campo !w-auto !py-1.5 text-sm" value={enc.responsavel_id} onChange={(e) => setEnc({ ...enc, responsavel_id: e.target.value })} aria-label="Responsável">
                  <option value="">Eu</option>
                  {(time.data ?? []).filter((p) => p.id !== eu?.id).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
                <input type="date" className="campo !w-auto !py-1.5 text-sm" value={enc.prazo} onChange={(e) => setEnc({ ...enc, prazo: e.target.value })} aria-label="Prazo" />
                <select className="campo !w-auto !py-1.5 text-sm" value={enc.prioridade} onChange={(e) => setEnc({ ...enc, prioridade: e.target.value as Prioridade })} aria-label="Prioridade">
                  {PRIORIDADES.map((p) => <option key={p} value={p}>{ROTULO_PRIORIDADE[p]}</option>)}
                </select>
                <button className="btn-primario !py-1.5" disabled={encaminhar.isPending || enc.titulo.trim().length < 2}><Plus size={14} /> Adicionar</button>
              </form>
            )}
            {encaminhar.error && <Erro erro={encaminhar.error} />}
            {r.tarefas.length === 0 ? <p className="text-sm text-folha-900/50">Nenhum encaminhamento ainda.</p> : <ListaTarefas tarefas={r.tarefas} aoAbrir={abrir} />}
          </div>
        </div>

        <div className="cartao h-fit space-y-3 p-5 text-sm">
          <div className="flex items-start gap-2"><Clock size={15} className="mt-0.5 text-folha-900/50" />
            <span>{inicio.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })}<br />{horaCurta(r.inicio)} – {horaCurta(fim.toISOString())}</span>
          </div>
          {r.local && <div className="flex items-start gap-2"><MapPin size={15} className="mt-0.5 text-folha-900/50" /><span className="break-all">{r.local}</span></div>}
          <div className="flex items-start gap-2"><Users size={15} className="mt-0.5 text-folha-900/50" /><span>{r.participantes_nomes.join(", ")}</span></div>
          {r.pauta && (
            <div className="border-t border-white/5 pt-3">
              <div className="rotulo">Pauta</div>
              <p className="whitespace-pre-wrap text-folha-900/80">{r.pauta}</p>
            </div>
          )}
          {(pode("projetos", "editar") || r.criado_por === eu?.id) && (
            <button className="pt-2 text-xs text-folha-900/50 hover:text-rose-300" onClick={() => { if (confirm("Excluir esta reunião? Os encaminhamentos continuam como tarefas.")) excluir.mutate(); }}>Excluir reunião</button>
          )}
        </div>
      </div>
      {aberta && <DetalheTarefa id={aberta} aoFechar={() => abrir(null)} />}
    </>
  );
}
