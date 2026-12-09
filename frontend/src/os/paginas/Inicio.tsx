/** Início do OS. Os indicadores entram junto com cada módulo (fases 1 a 5). */
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

import { Cabecalho, Selo } from "../../componentes/ui";
import { MODULOS } from "../modulos";
import { useSessaoOs } from "../sessao";
import { ROTULO_NIVEL } from "../tipos";

function saudacao(agora = new Date()) {
  const h = agora.getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export default function Inicio() {
  const { eu, pode } = useSessaoOs();
  const primeiroNome = eu?.nome.split(" ")[0];
  const meus = MODULOS.filter((m) => m.modulo !== "inicio" && pode(m.modulo));
  return (
    <>
      <Cabecalho
        titulo={`${saudacao()}, ${primeiroNome}`}
        sub="A operação da Serrano num lugar só: comercial, clientes, implantação, assinaturas e financeiro."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {meus.map(({ modulo, rotulo, descricao, icone: Icone, para, pronto, fase }) => {
          const nivel = eu?.permissoes[modulo] ?? "nenhum";
          const conteudo = (
            <>
              <div className="flex items-start justify-between gap-3">
                <span className={`rounded-xl p-2.5 ring-1 ${pronto ? "bg-broto-500/15 text-broto-300 ring-broto-400/25" : "bg-white/5 text-folha-900/50 ring-white/10"}`}>
                  <Icone size={20} />
                </span>
                {pronto ? <Selo tom="ok">{ROTULO_NIVEL[nivel]}</Selo> : <Selo>Fase {fase}</Selo>}
              </div>
              <h2 className="mt-4 text-lg font-bold">{rotulo}</h2>
              <p className="mt-1 text-sm text-folha-900/60">{descricao}</p>
              {pronto && (
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-broto-300">
                  Abrir <ArrowRight size={15} />
                </span>
              )}
            </>
          );
          return pronto ? (
            <Link key={modulo} to={para} className="cartao block p-5 transition hover:border-broto-400/40">{conteudo}</Link>
          ) : (
            <div key={modulo} className="cartao p-5 opacity-70">{conteudo}</div>
          );
        })}
      </div>
    </>
  );
}
