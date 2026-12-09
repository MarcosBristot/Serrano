import { LogOut, Menu, X } from "lucide-react";
import { Suspense, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";

import { Marca } from "../componentes/Marca";
import { Carregando } from "../componentes/ui";
import { Avisos } from "./Avisos";
import { MODULOS } from "./modulos";
import { useSessaoOs } from "./sessao";
import { ROTULO_PAPEL } from "./tipos";

function Navegacao({ aoNavegar }: { aoNavegar?: () => void }) {
  const { eu, pode, sair } = useSessaoOs();
  const visiveis = MODULOS.filter((m) => pode(m.modulo));
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between px-5 pb-6 pt-6">
        <div>
          <Marca tamanho={24} className="text-broto-400" />
          <div className="mt-1.5 text-[11px] font-medium uppercase tracking-[0.18em] text-folha-900/50">Serrano OS</div>
        </div>
        <div className="hidden lg:block"><Avisos /></div>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Menu principal">
        {visiveis.map(({ para, rotulo, icone: Icone, pronto }) => (
          <NavLink
            key={para}
            to={para}
            end={para === "/"}
            onClick={aoNavegar}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                isActive
                  ? "bg-broto-500/15 text-broto-300 ring-1 ring-broto-400/30"
                  : pronto
                    ? "text-folha-900/70 hover:bg-white/5 hover:text-folha-950"
                    : "text-folha-900/40 hover:bg-white/5"
              }`
            }
          >
            <Icone size={18} aria-hidden="true" />
            <span className="flex-1">{rotulo}</span>
            {!pronto && <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-folha-900/45">em breve</span>}
          </NavLink>
        ))}
      </nav>
      <div className="m-4 rounded-xl border border-white/10 bg-black/20 p-3">
        <div className="truncate text-sm font-semibold">{eu?.nome}</div>
        <div className="truncate text-xs text-folha-900/55">{eu?.papeis.map((p) => ROTULO_PAPEL[p]).join(" · ")}</div>
        <button onClick={sair} className="mt-2 flex items-center gap-2 text-xs font-semibold text-trigo-300 hover:text-trigo-200">
          <LogOut size={14} /> Sair
        </button>
      </div>
    </div>
  );
}

const LATERAL = "border-r border-white/10 bg-noite-900/70 backdrop-blur-xl";

export function LayoutOs() {
  const [aberto, setAberto] = useState(false);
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
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-white/10 bg-noite-900/80 px-4 py-3 backdrop-blur lg:hidden">
        <button onClick={() => setAberto(true)} className="rounded-lg p-2 text-folha-950" aria-label="Abrir menu"><Menu /></button>
        <Marca tamanho={18} className="text-broto-400" />
        <span className="text-xs font-semibold uppercase tracking-[0.18em] text-folha-900/50">OS</span>
        <div className="ml-auto"><Avisos alinhar="direita" /></div>
      </header>
      <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <Suspense fallback={<Carregando />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
