/** Campo de texto com @menção: ao digitar "@" aparece o time; quem for marcado recebe aviso. */
import { useRef, useState } from "react";

import { useResponsaveis } from "./consultas";

const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function useMencoes() {
  const [marcados, setMarcados] = useState<Map<string, string>>(new Map()); // id -> nome
  return {
    marcar: (id: string, nome: string) => setMarcados(new Map(marcados).set(id, nome)),
    /** Só vale quem ainda está escrito no texto. */
    ids: (texto: string) => [...marcados].filter(([, nome]) => texto.includes(`@${nome}`)).map(([id]) => id),
    limpar: () => setMarcados(new Map()),
  };
}

export function CampoComMencao({
  valor, aoMudar, aoMarcar, placeholder, className = "", maxLength = 5000,
}: {
  valor: string;
  aoMudar: (v: string) => void;
  aoMarcar: (id: string, nome: string) => void;
  placeholder?: string;
  className?: string;
  maxLength?: number;
}) {
  const time = useResponsaveis();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [busca, setBusca] = useState<string | null>(null);
  const [ativo, setAtivo] = useState(0);
  const opcoes = busca === null ? [] : (time.data ?? []).filter((p) => sem(p.nome).includes(sem(busca))).slice(0, 6);

  const atualizarBusca = (texto: string, cursor: number) => {
    const m = /(^|\s)@([\p{L}\d]*)$/u.exec(texto.slice(0, cursor));
    setBusca(m ? m[2] : null);
    setAtivo(0);
  };
  const escolher = (id: string, nome: string) => {
    const el = ref.current;
    const cursor = el?.selectionStart ?? valor.length;
    const antes = valor.slice(0, cursor).replace(/@([\p{L}\d]*)$/u, `@${nome} `);
    const novo = antes + valor.slice(cursor);
    aoMudar(novo);
    aoMarcar(id, nome);
    setBusca(null);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(antes.length, antes.length); });
  };

  return (
    <div className="relative">
      <textarea
        ref={ref}
        className={`campo ${className}`}
        placeholder={placeholder}
        value={valor}
        maxLength={maxLength}
        onChange={(e) => { aoMudar(e.target.value); atualizarBusca(e.target.value, e.target.selectionStart); }}
        onKeyDown={(e) => {
          if (!opcoes.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setAtivo((ativo + 1) % opcoes.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setAtivo((ativo - 1 + opcoes.length) % opcoes.length); }
          else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); escolher(opcoes[ativo].id, opcoes[ativo].nome); }
          else if (e.key === "Escape") setBusca(null);
        }}
        onBlur={() => setTimeout(() => setBusca(null), 150)}
      />
      {opcoes.length > 0 && (
        <ul className="absolute left-2 z-10 mt-1 w-60 overflow-hidden rounded-xl border border-white/10 bg-noite-900 shadow-2xl" role="listbox">
          {opcoes.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                onMouseDown={(e) => { e.preventDefault(); escolher(p.id, p.nome); }}
                className={`block w-full px-3 py-2 text-left text-sm ${i === ativo ? "bg-broto-500/20 text-broto-100" : "hover:bg-white/5"}`}
              >
                @{p.nome}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Mostra o texto com as @menções do time destacadas. */
export function TextoComMencoes({ texto, nomes }: { texto: string; nomes: string[] }) {
  if (!nomes.length) return <>{texto}</>;
  const esc = nomes.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length);
  const partes = texto.split(new RegExp(`(@(?:${esc.join("|")}))`, "g"));
  return <>{partes.map((p, i) => (i % 2 ? <b key={i} className="text-broto-300">{p}</b> : p))}</>;
}
