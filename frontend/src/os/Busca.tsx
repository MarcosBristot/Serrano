/** Busca rápida (Ctrl+K): vai para qualquer tela e acha tarefas, clientes, projetos e documentos. */
import { useQuery } from "@tanstack/react-query";
import { CheckSquare, CornerDownLeft, FileText, FolderKanban, Search, Users, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { api } from "../lib/api";
import type { ListaDocumentos } from "./documentos";
import { MODULOS } from "./modulos";
import { useSessaoOs } from "./sessao";
import type { Projeto, Tarefa } from "./tarefas";

interface Resultado { chave: string; titulo: string; sub?: string; para: string; icone: LucideIcon; grupo: string }

const sem = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function useAtraso<T>(valor: T, ms = 250): T {
  const [v, setV] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setV(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return v;
}

/** Abre com Ctrl+K / ⌘K ou com o evento "os:busca" (botão do menu). */
export function useAtalhoBusca(): [boolean, (v: boolean) => void] {
  const [aberta, setAberta] = useState(false);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAberta((v) => !v);
      }
    };
    const abrir = () => setAberta(true);
    window.addEventListener("keydown", tecla);
    window.addEventListener("os:busca", abrir);
    return () => { window.removeEventListener("keydown", tecla); window.removeEventListener("os:busca", abrir); };
  }, []);
  return [aberta, setAberta];
}

export const abrirBusca = () => window.dispatchEvent(new Event("os:busca"));

export function Busca({ aoFechar }: { aoFechar: () => void }) {
  const { pode } = useSessaoOs();
  const navegar = useNavigate();
  const [texto, setTexto] = useState("");
  const [sel, setSel] = useState(0);
  const termo = useAtraso(texto.trim());
  const buscar = termo.length >= 2;
  const lista = useRef<HTMLUListElement>(null);

  const tarefas = useQuery({
    queryKey: ["os", "busca", "tarefas", termo],
    queryFn: () => api<Tarefa[]>("/os/tarefas", { params: { escopo: "todas", busca: termo } }),
    enabled: buscar,
  });
  const contas = useQuery({
    queryKey: ["os", "busca", "contas", termo],
    queryFn: () => api<{ id: string; nome: string; cidade: string | null; uf: string | null }[]>("/os/contas", { params: { busca: termo } }),
    enabled: buscar && pode("clientes"),
  });
  const docs = useQuery({
    queryKey: ["os", "busca", "documentos", termo],
    queryFn: () => api<ListaDocumentos>("/os/documentos", { params: { busca: termo } }),
    enabled: buscar && pode("documentos"),
  });
  const projetos = useQuery({
    queryKey: ["os", "projetos", "todos"],
    queryFn: () => api<Projeto[]>("/os/projetos"),
    enabled: buscar && pode("projetos"),
    staleTime: 60_000,
  });

  const resultados = useMemo<Resultado[]>(() => {
    const q = sem(texto.trim());
    const telas = MODULOS.filter((m) => m.pronto && pode(m.modulo) && (!q || sem(m.rotulo).includes(q) || sem(m.descricao).includes(q)))
      .map((m) => ({ chave: `m${m.para}`, titulo: m.rotulo, sub: m.descricao, para: m.para, icone: m.icone, grupo: "Ir para" }));
    if (!buscar) return telas;
    const out: Resultado[] = [];
    for (const t of (tarefas.data ?? []).slice(0, 6)) {
      out.push({ chave: `t${t.id}`, titulo: t.titulo, sub: [t.responsavel_nome, t.projeto_nome ?? t.conta_nome].filter(Boolean).join(" · "), para: `/tarefas?t=${t.id}`, icone: CheckSquare, grupo: "Tarefas" });
    }
    for (const c of (contas.data ?? []).slice(0, 5)) {
      out.push({ chave: `c${c.id}`, titulo: c.nome, sub: [c.cidade, c.uf].filter(Boolean).join("/"), para: `/clientes/${c.id}`, icone: Users, grupo: "Clientes" });
    }
    for (const p of (projetos.data ?? []).filter((p) => sem(p.nome).includes(q)).slice(0, 5)) {
      out.push({ chave: `p${p.id}`, titulo: p.nome, sub: p.conta_nome ?? undefined, para: `/projetos/${p.id}`, icone: FolderKanban, grupo: "Projetos" });
    }
    for (const d of (docs.data?.itens ?? []).slice(0, 5)) {
      out.push({ chave: `d${d.id}`, titulo: d.titulo, sub: d.nome_arquivo ?? "Página", para: `/documentos/${d.id}`, icone: FileText, grupo: "Documentos" });
    }
    return [...out, ...telas];
  }, [texto, buscar, tarefas.data, contas.data, projetos.data, docs.data, pode]);

  const carregando = buscar && [tarefas, contas, docs].some((q) => q.isFetching);
  useEffect(() => {
    setSel(0);
  }, [texto]);
  useEffect(() => {
    lista.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const ir = (r: Resultado | undefined) => { if (r) { aoFechar(); navegar(r.para); } };
  let grupoAnterior = "";

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-3 pt-[12vh] backdrop-blur-sm" onMouseDown={aoFechar}>
      <div role="dialog" aria-label="Busca" className="cartao w-full max-w-xl overflow-hidden !bg-noite-900/95" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-white/10 px-4">
          <Search size={18} className="text-folha-900/50" />
          <input
            autoFocus
            className="w-full bg-transparent py-4 text-base outline-none placeholder:text-folha-900/40"
            placeholder="Buscar tarefa, cliente, projeto, documento ou tela…"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") aoFechar();
              else if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, resultados.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
              else if (e.key === "Enter") { e.preventDefault(); ir(resultados[sel]); }
            }}
          />
          <kbd className="hidden rounded-md border border-white/15 px-1.5 py-0.5 text-[10px] text-folha-900/50 sm:block">Esc</kbd>
        </div>
        <ul ref={lista} className="max-h-[60vh] overflow-y-auto p-2">
          {resultados.map((r, i) => {
            const cabecalho = r.grupo !== grupoAnterior ? r.grupo : null;
            grupoAnterior = r.grupo;
            const Icone = r.icone;
            return (
              <li key={r.chave}>
                {cabecalho && <div className="px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wide text-folha-900/45">{cabecalho}</div>}
                <button
                  data-i={i}
                  onMouseEnter={() => setSel(i)}
                  onClick={() => ir(r)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${i === sel ? "bg-broto-500/15" : ""}`}
                >
                  <Icone size={17} className={i === sel ? "text-broto-300" : "text-folha-900/50"} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{r.titulo}</span>
                    {r.sub && <span className="block truncate text-xs text-folha-900/55">{r.sub}</span>}
                  </span>
                  {i === sel && <CornerDownLeft size={14} className="text-folha-900/45" />}
                </button>
              </li>
            );
          })}
          {buscar && !carregando && resultados.length === 0 && (
            <li className="px-3 py-8 text-center text-sm text-folha-900/55">Nada encontrado para “{termo}”.</li>
          )}
          {carregando && <li className="px-3 py-2 text-xs text-folha-900/45">Buscando…</li>}
        </ul>
        <div className="flex gap-4 border-t border-white/10 px-4 py-2 text-[11px] text-folha-900/45">
          <span>↑↓ navegar</span><span>Enter abrir</span><span>Ctrl+K abre de qualquer tela</span>
        </div>
      </div>
    </div>
  );
}
