/** Configurações do OS: equipe (colaboradores, papéis e ajustes), matriz de permissões e auditoria. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, Plus, ShieldCheck, UserCog, Users, X } from "lucide-react";
import { useState } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";

import { Cabecalho, Carregando, Erro, Selo, Vazio } from "../../componentes/ui";
import { api } from "../../lib/api";
import { dataHora } from "../../lib/formato";
import { MODULOS } from "../modulos";
import { useSessaoOs } from "../sessao";
import {
  ROTULO_NIVEL, ROTULO_PAPEL,
  type Colaborador, type Modulo, type Nivel, type PapelOS, type PapelPadrao, type RegistroAuditoria,
  type RegistroHistorico,
} from "../tipos";

const PAPEIS: PapelOS[] = ["admin", "comercial", "operacao", "financeiro"];
const NIVEIS: Nivel[] = ["nenhum", "ler", "editar"];
const TOM_NIVEL = { editar: "ok", ler: "info", nenhum: "neutro" } as const;

export default function Configuracoes() {
  const { pode } = useSessaoOs();
  const abas = [
    { para: "/configuracoes/equipe", rotulo: "Equipe", icone: Users },
    { para: "/configuracoes/permissoes", rotulo: "Permissões", icone: ShieldCheck },
    ...(pode("configuracoes", "editar") ? [{ para: "/configuracoes/auditoria", rotulo: "Auditoria", icone: History }] : []),
  ];
  return (
    <>
      <Cabecalho titulo="Configurações" sub="Quem usa o Bolicho Serrano, o que cada um pode fazer e o registro de alterações." />
      <div className="mb-6 flex max-w-full shrink-0 gap-1 overflow-x-auto rounded-xl [scrollbar-width:none] border border-white/10 bg-white/5 p-1 [&>*]:shrink-0 [&>*]:whitespace-nowrap" role="tablist">
        {abas.map(({ para, rotulo, icone: Icone }) => (
          <NavLink key={para} to={para} className={({ isActive }) => `aba flex items-center gap-2 ${isActive ? "aba-ativa" : ""}`}>
            <Icone size={15} /> {rotulo}
          </NavLink>
        ))}
      </div>
      <Routes>
        <Route index element={<Navigate to="equipe" replace />} />
        <Route path="equipe" element={<Equipe />} />
        <Route path="permissoes" element={<Matriz />} />
        {pode("configuracoes", "editar") && <Route path="auditoria" element={<Auditoria />} />}
        <Route path="*" element={<Navigate to="equipe" replace />} />
      </Routes>
    </>
  );
}

// ------------------------------------------------------------------ equipe
function useColaboradores() {
  return useQuery({ queryKey: ["os", "colaboradores"], queryFn: () => api<Colaborador[]>("/os/colaboradores") });
}

function Equipe() {
  const { pode } = useSessaoOs();
  const editar = pode("configuracoes", "editar");
  const lista = useColaboradores();
  const [novo, setNovo] = useState(false);
  const [aberto, setAberto] = useState<Colaborador | null>(null);

  if (lista.isLoading) return <Carregando />;
  if (lista.error) return <Erro erro={lista.error} />;
  const colaboradores = lista.data ?? [];

  return (
    <div className="space-y-4">
      {editar && (
        <div className="flex justify-end">
          <button className="btn-primario" onClick={() => setNovo(true)}><Plus size={16} /> Adicionar colaborador</button>
        </div>
      )}
      {novo && <NovoColaborador aoFechar={() => setNovo(false)} />}
      {colaboradores.length === 0 ? (
        <Vazio titulo="Nenhum colaborador" texto="Cadastre a equipe pelo e-mail que cada pessoa usa para entrar." />
      ) : (
        <div className="cartao overflow-x-auto">
          <table className="tabela w-full">
            <thead>
              <tr><th>Nome</th><th>Papéis</th><th>Situação</th><th>Último acesso</th>{editar && <th />}</tr>
            </thead>
            <tbody>
              {colaboradores.map((c) => (
                <tr key={c.id} className={c.ativo ? "" : "opacity-50"}>
                  <td>
                    <div className="font-semibold">{c.nome}</div>
                    <div className="text-xs text-folha-900/55">{c.email}</div>
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {c.papeis.map((p) => <Selo key={p} tom={p === "admin" ? "atencao" : "neutro"}>{ROTULO_PAPEL[p]}</Selo>)}
                      {Object.keys(c.ajustes).length > 0 && <Selo tom="info">+{Object.keys(c.ajustes).length} ajuste(s)</Selo>}
                    </div>
                  </td>
                  <td>
                    {!c.ativo ? <Selo tom="alto">Desativado</Selo> : c.vinculado ? <Selo tom="ok">Ativo</Selo> : <Selo>Aguardando 1º acesso</Selo>}
                  </td>
                  <td className="text-folha-900/70">{c.ultimo_acesso_em ? dataHora(c.ultimo_acesso_em) : "—"}</td>
                  {editar && (
                    <td className="text-right">
                      <button className="btn-secundario !py-1.5" onClick={() => setAberto(c)}><UserCog size={15} /> Editar</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {aberto && <EditarColaborador colaborador={aberto} aoFechar={() => setAberto(null)} />}
    </div>
  );
}

function SeletorPapeis({ valor, onChange }: { valor: PapelOS[]; onChange: (v: PapelOS[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {PAPEIS.map((p) => {
        const marcado = valor.includes(p);
        return (
          <label key={p} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition ${
            marcado ? "border-broto-400/50 bg-broto-500/15 text-broto-200" : "border-white/15 bg-white/5 text-folha-900/70"
          }`}>
            <input
              type="checkbox"
              className="accent-[#8cc63f]"
              checked={marcado}
              onChange={() => onChange(marcado ? valor.filter((x) => x !== p) : [...valor, p])}
            />
            {ROTULO_PAPEL[p]}
          </label>
        );
      })}
    </div>
  );
}

function NovoColaborador({ aoFechar }: { aoFechar: () => void }) {
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [papeis, setPapeis] = useState<PapelOS[]>(["operacao"]);
  const criar = useMutation({
    mutationFn: () => api<Colaborador>("/os/colaboradores", { metodo: "POST", corpo: { nome, email, papeis } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["os", "colaboradores"] });
      aoFechar();
    },
  });
  return (
    <form
      className="cartao space-y-4 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        criar.mutate();
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Novo colaborador</h2>
        <button type="button" onClick={aoFechar} aria-label="Fechar" className="text-folha-900/60 hover:text-folha-950"><X size={18} /></button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="rotulo" htmlFor="nc-nome">Nome</label>
          <input id="nc-nome" className="campo" required minLength={2} value={nome} onChange={(e) => setNome(e.target.value)} />
        </div>
        <div>
          <label className="rotulo" htmlFor="nc-email">E-mail de login</label>
          <input id="nc-email" type="email" className="campo" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
      </div>
      <div>
        <span className="rotulo">Papéis</span>
        <SeletorPapeis valor={papeis} onChange={setPapeis} />
        <p className="mt-2 text-xs text-folha-900/55">Pode marcar mais de um: o acesso é a soma dos papéis.</p>
      </div>
      {criar.error && <Erro erro={criar.error} />}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button>
        <button className="btn-primario" disabled={criar.isPending || papeis.length === 0}>Cadastrar</button>
      </div>
      <p className="text-xs text-folha-900/55">A pessoa entra em os.sistemaserrano.com.br com o mesmo login do painel. Se ainda não tiver conta, crie no painel com este e-mail.</p>
    </form>
  );
}

function EditarColaborador({ colaborador: c, aoFechar }: { colaborador: Colaborador; aoFechar: () => void }) {
  const qc = useQueryClient();
  const { eu } = useSessaoOs();
  const [nome, setNome] = useState(c.nome);
  const [papeis, setPapeis] = useState<PapelOS[]>(c.papeis);
  const [ajustes, setAjustes] = useState<Partial<Record<Modulo, Nivel>>>(c.ajustes);
  const padroes = useQuery({ queryKey: ["os", "papeis"], queryFn: () => api<PapelPadrao[]>("/os/papeis") });
  const historico = useQuery({
    queryKey: ["os", "historico", "colaborador", c.id],
    queryFn: () => api<RegistroHistorico[]>(`/os/historico/colaborador/${c.id}`),
  });

  const salvar = useMutation({
    mutationFn: (corpo: Record<string, unknown>) =>
      api<Colaborador>(`/os/colaboradores/${c.id}`, { metodo: "PATCH", corpo }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["os"] });
      aoFechar();
    },
  });

  // Padrão dos papéis marcados (o maior nível de cada módulo), para mostrar o efeito dos ajustes.
  const peso: Record<Nivel, number> = { nenhum: 0, ler: 1, editar: 2 };
  const padrao = (m: Modulo): Nivel =>
    (padroes.data ?? [])
      .filter((p) => papeis.includes(p.papel))
      .map((p) => p.permissoes[m])
      .reduce<Nivel>((a, b) => (peso[b] > peso[a] ? b : a), "nenhum");

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={aoFechar} />
      <div className="relative h-full w-full max-w-xl overflow-y-auto border-l border-white/10 bg-noite-900 p-6">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold">{c.nome}</h2>
            <div className="text-sm text-folha-900/60">{c.email}</div>
          </div>
          <button onClick={aoFechar} aria-label="Fechar" className="text-folha-900/60 hover:text-folha-950"><X /></button>
        </div>

        <div className="space-y-5">
          <div>
            <label className="rotulo" htmlFor="ec-nome">Nome</label>
            <input id="ec-nome" className="campo" value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div>
            <span className="rotulo">Papéis</span>
            <SeletorPapeis valor={papeis} onChange={setPapeis} />
          </div>
          <div>
            <span className="rotulo">Acesso por módulo</span>
            <p className="mb-2 text-xs text-folha-900/55">"Padrão do papel" segue os papéis marcados. Mude só quando precisar de uma exceção.</p>
            <div className="divide-y divide-white/5 rounded-xl border border-white/10">
              {MODULOS.map(({ modulo, rotulo }) => (
                <div key={modulo} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="text-sm font-semibold">{rotulo}</span>
                  <select
                    className="campo !w-auto !py-1.5"
                    aria-label={`Acesso a ${rotulo}`}
                    value={ajustes[modulo] ?? ""}
                    onChange={(e) => {
                      const v = e.target.value as Nivel | "";
                      const prox = { ...ajustes };
                      if (v) prox[modulo] = v;
                      else delete prox[modulo];
                      setAjustes(prox);
                    }}
                  >
                    <option value="">Padrão do papel ({ROTULO_NIVEL[padrao(modulo)]})</option>
                    {NIVEIS.map((n) => <option key={n} value={n}>{ROTULO_NIVEL[n]}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {salvar.error && <Erro erro={salvar.error} />}
          <div className="flex flex-wrap justify-between gap-2">
            {c.id !== eu?.id ? (
              <button
                className={c.ativo ? "btn-secundario !text-rose-300" : "btn-secundario"}
                disabled={salvar.isPending}
                onClick={() => salvar.mutate({ ativo: !c.ativo })}
              >
                {c.ativo ? "Desativar acesso" : "Reativar acesso"}
              </button>
            ) : <span />}
            <button
              className="btn-primario"
              disabled={salvar.isPending || papeis.length === 0}
              onClick={() => salvar.mutate({ nome, papeis, permissoes: ajustes })}
            >
              Salvar
            </button>
          </div>

          <div>
            <h3 className="mb-2 mt-2 text-sm font-bold uppercase tracking-wide text-folha-900/60">Histórico</h3>
            {historico.isLoading ? <Carregando /> : (
              <ol className="space-y-3 border-l border-white/10 pl-4">
                {(historico.data ?? []).map((h) => (
                  <li key={h.id} className="text-sm">
                    <div>{h.texto}</div>
                    <div className="text-xs text-folha-900/50">{dataHora(h.criado_em)}</div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ permissões
function Matriz() {
  const padroes = useQuery({ queryKey: ["os", "papeis"], queryFn: () => api<PapelPadrao[]>("/os/papeis") });
  if (padroes.isLoading) return <Carregando />;
  if (padroes.error) return <Erro erro={padroes.error} />;
  return (
    <div className="cartao overflow-x-auto">
      <table className="tabela w-full">
        <thead>
          <tr>
            <th>Módulo</th>
            {(padroes.data ?? []).map((p) => <th key={p.papel}>{p.rotulo}</th>)}
          </tr>
        </thead>
        <tbody>
          {MODULOS.map(({ modulo, rotulo }) => (
            <tr key={modulo}>
              <td className="font-semibold">{rotulo}</td>
              {(padroes.data ?? []).map((p) => (
                <td key={p.papel}><Selo tom={TOM_NIVEL[p.permissoes[modulo]]}>{ROTULO_NIVEL[p.permissoes[modulo]]}</Selo></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-white/5 px-4 py-3 text-xs text-folha-900/55">
        Quem tem mais de um papel recebe o maior acesso de cada módulo. Exceções individuais são feitas na aba Equipe.
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ auditoria
const ROTULO_ACAO: Record<string, string> = { POST: "Criou", PATCH: "Alterou", PUT: "Alterou", DELETE: "Excluiu" };

function Auditoria() {
  const lista = useQuery({ queryKey: ["os", "auditoria"], queryFn: () => api<RegistroAuditoria[]>("/os/auditoria", { params: { limite: 100 } }) });
  if (lista.isLoading) return <Carregando />;
  if (lista.error) return <Erro erro={lista.error} />;
  if (!lista.data?.length) return <Vazio titulo="Nenhuma alteração ainda" texto="Toda criação, alteração e exclusão feita no OS aparece aqui." />;
  return (
    <div className="cartao overflow-x-auto">
      <table className="tabela w-full">
        <thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Registro</th></tr></thead>
        <tbody>
          {lista.data.map((a) => {
            const [metodo] = a.acao.split(" ");
            return (
              <tr key={a.id}>
                <td className="whitespace-nowrap text-folha-900/70">{dataHora(a.criado_em)}</td>
                <td className="font-semibold">{a.ator_nome ?? "—"}</td>
                <td>{ROTULO_ACAO[metodo] ?? metodo} · {a.recurso_tipo?.replace("os.", "")}</td>
                <td className="font-mono text-xs text-folha-900/55">{a.recurso_id?.slice(0, 8) ?? "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
