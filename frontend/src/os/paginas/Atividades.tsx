/** Atividades: o que o time fez, em ordem, com filtro por pessoa e por tipo de item. */
import { useInfiniteQuery } from "@tanstack/react-query";
import { Activity } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { Cabecalho, Carregando, Erro, Vazio } from "../../componentes/ui";
import { api } from "../../lib/api";
import { useResponsaveis } from "../consultas";
import { ROTULO_ENTIDADE, linkDaEntidade, type Atividade } from "../tarefas";

const TAMANHO = 50;

function dia(iso: string) {
  const d = new Date(iso);
  const hoje = new Date();
  const ontem = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === hoje.toDateString()) return "Hoje";
  if (d.toDateString() === ontem.toDateString()) return "Ontem";
  return d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}

export default function Atividades() {
  const responsaveis = useResponsaveis();
  const [pessoa, setPessoa] = useState("");
  const [entidade, setEntidade] = useState("");
  const feed = useInfiniteQuery({
    queryKey: ["os", "atividades", pessoa, entidade],
    queryFn: ({ pageParam }) => api<Atividade[]>("/os/atividades", {
      params: { autor_id: pessoa || undefined, entidade: entidade || undefined, antes_de: pageParam, limite: TAMANHO },
    }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (ultima) => (ultima.length === TAMANHO ? ultima[ultima.length - 1].id : undefined),
    refetchInterval: 60_000,
  });
  const itens = feed.data?.pages.flat() ?? [];
  const grupos: [string, Atividade[]][] = [];
  for (const a of itens) {
    const d = dia(a.criado_em);
    if (grupos.length && grupos[grupos.length - 1][0] === d) grupos[grupos.length - 1][1].push(a);
    else grupos.push([d, [a]]);
  }

  return (
    <>
      <Cabecalho titulo="Atividades" sub="Tudo o que o time registrou e mudou no OS: tarefas, projetos, clientes e comercial." />
      <div className="mb-5 flex flex-wrap gap-2">
        <select className="campo !w-auto !py-2" value={pessoa} onChange={(e) => setPessoa(e.target.value)} aria-label="Filtrar por pessoa">
          <option value="">Todo o time</option>
          {(responsaveis.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
        </select>
        <select className="campo !w-auto !py-2" value={entidade} onChange={(e) => setEntidade(e.target.value)} aria-label="Filtrar por tipo">
          <option value="">Tudo</option>
          {Object.entries(ROTULO_ENTIDADE).map(([k, v]) => <option key={k} value={k}>{v}s</option>)}
        </select>
      </div>
      {feed.isLoading ? <Carregando /> : feed.error ? <Erro erro={feed.error} /> : itens.length === 0 ? (
        <Vazio titulo="Nada por aqui ainda" texto="As ações do time aparecem aqui conforme vocês usam o OS." />
      ) : (
        <div className="space-y-6">
          {grupos.map(([d, lista]) => (
            <section key={d}>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-folha-900/55 first-letter:uppercase">{d}</h3>
              <ol className="cartao divide-y divide-white/5">
                {lista.map((a) => {
                  const link = linkDaEntidade(a.entidade, a.entidade_id);
                  const alvo = a.alvo_nome ?? "(item excluído)";
                  return (
                    <li key={a.id} className="flex gap-3 px-4 py-3 text-sm">
                      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/5 text-xs font-bold text-folha-900/70">
                        {(a.autor_nome ?? "⚙")[0]}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className={a.tipo === "nota" ? "" : "text-folha-900/80"}>
                          {a.tipo === "nota" && <b>{a.autor_nome} comentou: </b>}
                          <span className="whitespace-pre-wrap">{a.tipo === "nota" && a.texto.length > 280 ? a.texto.slice(0, 277) + "…" : a.texto}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-folha-900/50">
                          {ROTULO_ENTIDADE[a.entidade] ?? a.entidade}:{" "}
                          {link && a.alvo_nome ? <Link to={link} className="text-broto-300 hover:underline">{alvo}</Link> : alvo}
                          {" · "}{new Date(a.criado_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
          {feed.hasNextPage && (
            <div className="flex justify-center">
              <button className="btn-secundario" onClick={() => feed.fetchNextPage()} disabled={feed.isFetchingNextPage}><Activity size={15} /> Carregar mais</button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
