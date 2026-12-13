import { ChevronDown, LogOut, Menu, Search, X } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";

import { MarcaBolicho } from "./MarcaBolicho";
import { Carregando } from "../componentes/ui";
import { Avisos } from "./Avisos";
import { Busca, abrirBusca, useAtalhoBusca } from "./Busca";
import { Falha } from "./Falha";
import { GRUPOS, MODULOS } from "./modulos";
import { useSessaoOs } from "./sessao";
import { ROTULO_PAPEL } from "./tipos";

const iniciais = (nome = "") => nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

const CHAVE_RECOLHIDOS = "bolicho.menu.recolhidos";
function useRecolhidos() {
  const [recolhidos, setRecolhidos] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(CHAVE_RECOLHIDOS) ?? "[]"); } catch { return []; }
  });
  const alternar = (id: string) => setRecolhidos((atual) => {
    const novo = atual.includes(id) ? atual.filter((g) => g !== id) : [...atual, id];
    localStorage.setItem(CHAVE_RECOLHIDOS, JSON.stringify(novo));
    return novo;
  });
  return { recolhidos, alternar };
}

function Navegacao({ aoNavegar }: { aoNavegar?: () => void }) {
  const { eu, pode, sair } = useSessaoOs();
  const { pathname } = useLocation();
  const { recolhidos, alternar } = useRecolhidos();
  const visiveis = MODULOS.filter((m) => m.pronto && pode(m.modulo));
  const ativo = (para: string) => (para === "/" ? pathname === "/" : pathname === para || pathname.startsWith(para + "/"));
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between px-5 pb-3 pt-5">
        <MarcaBolicho tamanho={22} />
        <div className="hidden lg:block"><Avisos /></div>
      </div>
      <div className="px-3 pb-3">
        <button
          onClick={() => { aoNavegar?.(); abrirBusca(); }}
          className="flex w-full items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-folha-900/55 transition hover:border-white/20 hover:text-folha-900/80"
        >
          <Search size={16} /> <span className="flex-1 text-left">Buscar…</span>
          <kbd className="rounded-md border border-white/15 px-1.5 text-[10px]">{MAC ? "⌘" : "Ctrl"} K</kbd>
        </button>
      </div>
      <nav className="flex-1 space-y-2 overflow-y-auto px-3 pb-2" aria-label="Menu principal">
        {GRUPOS.map((g) => {
          const itens = visiveis.filter((m) => m.grupo === g.id);
          if (!itens.length) return null;
          // O grupo da tela aberta nunca fica escondido.
          const fechado = recolhidos.includes(g.id) && !itens.some((m) => ativo(m.para));
          return (
            <div key={g.id}>
              <button
                type="button"
                onClick={() => alternar(g.id)}
                aria-expanded={!fechado}
                className="flex w-full items-center justify-between rounded-lg px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-folha-900/40 hover:text-folha-900/70"
              >
                {g.rotulo}
                <ChevronDown size={13} className={`transition ${fechado ? "-rotate-90" : ""}`} aria-hidden="true" />
              </button>
              <div className={`space-y-0.5 ${fechado ? "hidden" : ""}`}>
                {itens.map(({ para, rotulo, icone: Icone }) => (
                  <NavLink
                    key={para}
                    to={para}
                    end={para === "/"}
                    onClick={aoNavegar}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-xl px-3 py-1.5 text-sm font-semibold transition ${
                        isActive ? "bg-broto-500/15 text-broto-300 ring-1 ring-broto-400/30" : "text-folha-900/70 hover:bg-white/5 hover:text-folha-950"
                      }`
                    }
                  >
                    <Icone size={17} aria-hidden="true" />
                    {rotulo}
                  </NavLink>
                ))}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="m-3 mt-1 flex items-center gap-3 rounded-xl border border-white/10 bg-black/20 p-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-broto-500/20 text-sm font-bold text-broto-300">{iniciais(eu?.nome)}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{eu?.nome}</div>
          <div className="truncate text-xs text-folha-900/55">{eu?.papeis.map((p) => ROTULO_PAPEL[p]).join(" · ")}</div>
        </div>
        <button onClick={sair} title="Sair" aria-label="Sair" className="rounded-lg p-1.5 text-folha-900/55 hover:bg-white/5 hover:text-trigo-300">
          <LogOut size={16} />
        </button>
      </div>
    </div>
  );
}

/** Nome da tela na aba do navegador. */
function useTituloDaAba() {
  const { pathname } = useLocation();
  useEffect(() => {
    const m = [...MODULOS].sort((a, b) => b.para.length - a.para.length).find((x) => x.para === "/" ? pathname === "/" : pathname.startsWith(x.para));
    document.title = m && m.para !== "/" ? `${m.rotulo} · Bolicho Serrano` : "Bolicho Serrano";
  }, [pathname]);
}

const LATERAL = "border-r border-white/10 bg-noite-900/70 backdrop-blur-xl";

export function LayoutOs() {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useAtalhoBusca();
  const { pathname } = useLocation();
  useTituloDaAba();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="min-h-screen lg:pl-64">
      <aside className={`fixed inset-y-0 left-0 z-30 hidden w-64 lg:block ${LATERAL}`}>
        <Navegacao />
      </aside>
      {aberto && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setAberto(false)} />
          <aside className={`absolute inset-y-0 left-0 w-72 ${LATERAL}`}>
            <button onClick={() => setAberto(false)} className="absolute right-3 top-6 text-folha-900/70" aria-label="Fechar menu"><X /></button>
            <Navegacao aoNavegar={() => setAberto(false)} />
          </aside>
        </div>
      )}
      <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-white/10 bg-noite-900/80 px-3 py-2.5 backdrop-blur lg:hidden">
        <button onClick={() => setAberto(true)} className="rounded-lg p-2 text-folha-950" aria-label="Abrir menu"><Menu /></button>
        <MarcaBolicho tamanho={17} compacta />
        <button onClick={() => setBusca(true)} className="ml-auto rounded-lg p-2 text-folha-900/70" aria-label="Buscar"><Search size={20} /></button>
        <Avisos alinhar="direita" />
      </header>
      <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <Falha key={pathname}>
          <Suspense fallback={<Carregando />}>
            <Outlet />
          </Suspense>
        </Falha>
      </main>
      {busca && <Busca aoFechar={() => setBusca(false)} />}
    </div>
  );
}
