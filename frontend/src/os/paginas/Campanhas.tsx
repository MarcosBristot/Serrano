/** Visitas do site (campanhas): acessos por origem (sem cookies) e quais contatos cada divulgação trouxe. */
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, Eye, Link2, MousePointerClick, Smartphone, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { Cabecalho, Carregando, Erro, Kpi, Selo, Vazio } from "../../componentes/ui";
import { api } from "../../lib/api";
import { ROTULO_ESTAGIO, TOM_ESTAGIO, type Estagio } from "../crm";
import { useSessaoOs } from "../sessao";

const SITE = ((import.meta.env.VITE_SITE_URL as string | undefined) ?? "https://sistemaserrano.com.br").replace(/\/$/, "");
// Mesma cor de receita/positivo do OS (validada contra o fundo escuro dos cartões).
const COR = "#6fa82e";

interface Origem { fonte: string; campanha: string | null; visitas: number; visitantes: number; contatos: number; clientes: number }
interface Painel {
  de: string; ate: string;
  visitas: number; visitantes: number; celular: number; contatos: number; clientes: number;
  visitantes_hoje: number; visitantes_total: number; desde: string | null;
  origens: Origem[];
  serie: { dia: string; visitantes: number; contatos: number }[];
  paginas: { pagina: string; visitas: number }[];
  pedidos: { id: string; nome: string; fazenda: string | null; fonte: string; campanha: string | null; criado_em: string; conta_id: string | null; estagio: Estagio | null }[];
}

const NOME_FONTE: Record<string, string> = {
  instagram: "Instagram", facebook: "Facebook", whatsapp: "WhatsApp", google: "Google", youtube: "YouTube",
  linkedin: "LinkedIn", tiktok: "TikTok", email: "E-mail", bing: "Bing", direto: "Direto (sem origem)",
};
const nomeFonte = (f: string) => NOME_FONTE[f] ?? f;
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "—");
const dataCurta = (iso: string) => iso.slice(0, 10).split("-").reverse().slice(0, 2).join("/");

export default function Campanhas() {
  const { pode } = useSessaoOs();
  const [dias, setDias] = useState(30);
  const painel = useQuery({
    queryKey: ["os", "campanhas", dias],
    queryFn: () => api<Painel>("/os/campanhas", { params: { dias } }),
  });
  const p = painel.data;

  return (
    <>
      <Cabecalho
        titulo="Visitas do site"
        sub="Quantas pessoas acessaram sistemaserrano.com.br, de onde vieram e quais pedidos cada divulgação trouxe."
      />
      {p && (
        <div className="cartao-destaque mb-5 flex flex-wrap items-end gap-x-10 gap-y-4 p-5">
          <Destaque rotulo="Pessoas hoje" valor={p.visitantes_hoje} />
          <Destaque rotulo={p.desde ? `Total desde ${p.desde.split("-").reverse().join("/")}` : "Total"} valor={p.visitantes_total} />
          <p className="min-w-[220px] flex-1 text-xs text-folha-900/55">
            A contagem é anônima e sem cookies: quem volta em outro dia conta de novo. Acessos feitos enquanto o servidor está desligado não entram.
          </p>
        </div>
      )}
      <GeradorDeLink />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="flex max-w-full shrink-0 gap-1 overflow-x-auto rounded-xl [scrollbar-width:none] border border-white/10 bg-white/5 p-1 [&>*]:shrink-0 [&>*]:whitespace-nowrap">
          {[1, 7, 30, 90].map((d) => (
            <button key={d} onClick={() => setDias(d)} className={`aba ${dias === d ? "aba-ativa" : ""}`}>{d === 1 ? "Hoje" : `${d} dias`}</button>
          ))}
        </div>
        {p && <span className="text-sm text-folha-900/55">{p.de === p.ate ? dataCurta(p.ate) : `${dataCurta(p.de)} a ${dataCurta(p.ate)}`}</span>}
      </div>

      {painel.isLoading ? <Carregando /> : painel.error || !p ? <Erro erro={painel.error} /> : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Kpi rotulo="Pessoas no período" valor={p.visitantes.toLocaleString("pt-BR")} icone={Users}
              detalhe={`${p.visitas.toLocaleString("pt-BR")} páginas vistas`} />
            <Kpi rotulo="Pelo celular" valor={pct(p.celular, p.visitas)} icone={Smartphone} tom="ceu" detalhe="das páginas vistas" />
            <Kpi rotulo="Pedidos pelo site" valor={String(p.contatos)} icone={UserPlus} tom="trigo"
              detalhe={`${pct(p.contatos, p.visitantes)} dos visitantes`} />
            <Kpi rotulo="Viraram clientes" valor={String(p.clientes)} icone={MousePointerClick}
              detalhe={p.contatos ? `${pct(p.clientes, p.contatos)} dos pedidos` : "Nenhum pedido no período"} />
          </div>

          {p.visitas === 0 && p.contatos === 0 ? (
            <Vazio titulo="Nenhuma visita neste período"
              texto="Escolha um período maior ou use o gerador acima no link do story ou do post para saber o que cada divulgação traz." />
          ) : (
            <>
              <div className="mb-6 grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <GraficoDias serie={p.serie} />
                <Paginas paginas={p.paginas} total={p.visitas} />
              </div>
              <Origens origens={p.origens} />
              <div className="cartao mt-6 p-5">
                <h2 className="mb-1 font-bold">Pedidos recebidos pelo site</h2>
                <p className="mb-3 text-sm text-folha-900/55">Quem preencheu o formulário e de onde veio. Cada pedido já está no funil do Comercial.</p>
                {p.pedidos.length === 0 ? <p className="text-sm text-folha-900/55">Nenhum pedido no período.</p> : (
                  <ul className="divide-y divide-white/5">
                    {p.pedidos.map((c) => (
                      <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                        <div className="min-w-0">
                          {c.conta_id && pode("clientes")
                            ? <Link to={`/clientes/${c.conta_id}`} className="font-semibold hover:underline">{c.fazenda || c.nome}</Link>
                            : <span className="font-semibold">{c.fazenda || c.nome}</span>}
                          {c.fazenda && <span className="text-folha-900/55"> · {c.nome}</span>}
                          <div className="text-xs text-folha-900/50">
                            {nomeFonte(c.fonte)}{c.campanha && ` · ${c.campanha}`} · {new Date(c.criado_em).toLocaleDateString("pt-BR")}
                          </div>
                        </div>
                        {c.estagio && <Selo tom={TOM_ESTAGIO[c.estagio]}>{ROTULO_ESTAGIO[c.estagio]}</Selo>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}

function Destaque({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div>
      <div className="font-display text-4xl font-extrabold text-folha-950">{valor.toLocaleString("pt-BR")}</div>
      <div className="text-sm font-semibold text-folha-900/60">{rotulo}</div>
    </div>
  );
}

// ---------------------------------------------------------------- link com campanha
const FONTES: [string, string][] = [["instagram", "Instagram"], ["facebook", "Facebook"], ["whatsapp", "WhatsApp"], ["linkedin", "LinkedIn"], ["email", "E-mail"], ["outro", "Outro"]];
const MEIOS: [string, string][] = [["story", "Story"], ["post", "Post"], ["impulsionado", "Impulsionado (pago)"], ["bio", "Link da bio"], ["mensagem", "Mensagem"], ["", "—"]];

function slug(texto: string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

function GeradorDeLink() {
  const [aberto, setAberto] = useState(false);
  const [fonte, setFonte] = useState("instagram");
  const [meio, setMeio] = useState("story");
  const [nome, setNome] = useState("");
  const [copiado, setCopiado] = useState(false);
  const campanha = slug(nome);
  const params = new URLSearchParams({ utm_source: fonte, ...(meio ? { utm_medium: meio } : {}), ...(campanha ? { utm_campaign: campanha } : {}) });
  const link = `${SITE}/?${params.toString()}`;
  const copiar = async () => {
    await navigator.clipboard.writeText(link);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  if (!aberto) {
    return (
      <button className="btn-secundario mb-5" onClick={() => setAberto(true)}><Link2 size={16} /> Gerar link para uma divulgação</button>
    );
  }
  return (
    <div className="cartao mb-6 space-y-4 p-5">
      <div>
        <h2 className="font-bold">Link para uma divulgação</h2>
        <p className="text-sm text-folha-900/55">Use este link no story, post ou mensagem. As visitas e os pedidos que vierem dele aparecem com o nome da campanha.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div><label className="rotulo">Onde vai ser publicado</label>
          <select className="campo" value={fonte} onChange={(e) => setFonte(e.target.value)}>
            {FONTES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </div>
        <div><label className="rotulo">Formato</label>
          <select className="campo" value={meio} onChange={(e) => setMeio(e.target.value)}>
            {MEIOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </div>
        <div><label className="rotulo">Nome da campanha</label>
          <input className="campo" maxLength={60} placeholder="Ex.: Story dezembro" value={nome} onChange={(e) => setNome(e.target.value)} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-xl bg-white/5 px-3 py-2 text-xs text-folha-900/80">{link}</code>
        <button className="btn-primario" onClick={copiar} disabled={!campanha}>{copiado ? <><Check size={16} /> Copiado</> : <><Copy size={16} /> Copiar link</>}</button>
        <button className="btn-secundario" onClick={() => setAberto(false)}>Fechar</button>
      </div>
      {!campanha && <p className="text-xs text-folha-900/55">Dê um nome à campanha para poder comparar com as outras.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- gráficos e tabelas
function GraficoDias({ serie }: { serie: Painel["serie"] }) {
  const [foco, setFoco] = useState<number | null>(null);
  const n = serie.length;
  const max = Math.max(1, ...serie.map((s) => s.visitantes));
  const L = 560, A = 170, base = 140, topo = 12, coluna = L / n, barra = Math.max(2, Math.min(22, coluna - (n > 40 ? 1 : 4)));
  const y = (v: number) => base - (v / max) * (base - topo);
  const passo = Math.ceil(n / 8);
  return (
    <div className="cartao p-5">
      <h2 className="mb-3 font-bold">Visitantes por dia</h2>
      <div className="relative">
        <svg viewBox={`0 0 ${L} ${A}`} className="w-full" role="img" aria-label="Visitantes por dia no período">
          {[0.5, 1].map((f) => <line key={f} x1={0} x2={L} y1={y(max * f)} y2={y(max * f)} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 4" />)}
          <text x={0} y={y(max) - 3} fontSize={10} className="fill-folha-900/45">{max}</text>
          <line x1={0} x2={L} y1={base} y2={base} stroke="rgba(255,255,255,0.2)" />
          {serie.map((s, i) => {
            const x = coluna * i + (coluna - barra) / 2;
            const alt = Math.max(s.visitantes > 0 ? 3 : 0, base - y(s.visitantes));
            const r = Math.min(4, barra / 2, alt);
            return (
              <g key={s.dia} onMouseEnter={() => setFoco(i)} onMouseLeave={() => setFoco(null)}>
                <rect x={coluna * i} y={0} width={coluna} height={A} fill={foco === i ? "rgba(255,255,255,0.05)" : "transparent"} />
                {s.visitantes > 0 && (
                  <path fill={COR} d={`M${x},${base} v${-(alt - r)} q0,-${r} ${r},-${r} h${barra - 2 * r} q${r},0 ${r},${r} v${alt - r} z`} />
                )}
                {s.contatos > 0 && <circle cx={coluna * i + coluna / 2} cy={base + 7} r={3} className="fill-trigo-300" />}
                {((i % passo === 0 && n - 1 - i >= passo / 2) || i === n - 1) && (
                  <text x={coluna * i + coluna / 2} y={base + 24} textAnchor="middle" fontSize={10} className="fill-folha-900/55">{dataCurta(s.dia)}</text>
                )}
              </g>
            );
          })}
        </svg>
        {foco !== null && (
          <div className="pointer-events-none absolute top-0 z-10 w-max -translate-x-1/2 rounded-xl border border-white/10 bg-noite-900/95 px-3 py-2 text-xs shadow-lg"
            style={{ left: `${Math.min(88, Math.max(12, ((foco + 0.5) / n) * 100))}%` }}>
            <div className="mb-0.5 font-semibold">{dataCurta(serie[foco].dia)}</div>
            <div className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: COR }} />{serie[foco].visitantes} visitante(s)</div>
            {serie[foco].contatos > 0 && <div className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-trigo-300" />{serie[foco].contatos} pedido(s)</div>}
          </div>
        )}
      </div>
      <p className="mt-1 flex items-center gap-1.5 text-xs text-folha-900/45"><span className="h-2 w-2 rounded-full bg-trigo-300" /> dia com pedido pelo formulário</p>
    </div>
  );
}

function Paginas({ paginas, total }: { paginas: Painel["paginas"]; total: number }) {
  const nome = (p: string) => (p === "/" ? "Página inicial" : p.replace(/^\//, "").replace(/\.html$/, "").replace(/^./, (c) => c.toUpperCase()));
  return (
    <div className="cartao p-5">
      <h2 className="mb-3 flex items-center gap-2 font-bold"><Eye size={16} /> Páginas mais vistas</h2>
      <ul className="space-y-3">
        {paginas.map((p) => (
          <li key={p.pagina}>
            <div className="mb-1 flex justify-between gap-2 text-sm">
              <span className="truncate">{nome(p.pagina)}</span>
              <span className="tabular-nums text-folha-900/70">{p.visitas}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/5">
              <div className="h-full rounded-full" style={{ width: `${total ? Math.max(2, (p.visitas / total) * 100) : 0}%`, background: COR }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Origens({ origens }: { origens: Origem[] }) {
  return (
    <div className="cartao overflow-x-auto">
      <div className="px-5 pt-5">
        <h2 className="font-bold">De onde vêm</h2>
        <p className="text-sm text-folha-900/55">Com o link gerado acima, cada divulgação aparece separada. Sem ele, a origem é deduzida pelo site anterior ou pelo app.</p>
      </div>
      <table className="mt-3 w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-white/10 text-left text-xs uppercase tracking-wide text-folha-900/50">
            <th className="px-5 py-2 font-semibold">Origem</th>
            <th className="px-3 py-2 text-right font-semibold">Visitantes</th>
            <th className="px-3 py-2 text-right font-semibold">Páginas vistas</th>
            <th className="px-3 py-2 text-right font-semibold">Pedidos</th>
            <th className="px-3 py-2 text-right font-semibold">Conversão</th>
            <th className="px-5 py-2 text-right font-semibold">Clientes</th>
          </tr>
        </thead>
        <tbody>
          {origens.map((o) => (
            <tr key={`${o.fonte}|${o.campanha ?? ""}`} className="border-b border-white/5 last:border-0">
              <td className="px-5 py-2.5">
                <span className="font-semibold">{nomeFonte(o.fonte)}</span>
                {o.campanha && <span className="text-folha-900/60"> · {o.campanha}</span>}
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">{o.visitantes}</td>
              <td className="px-3 py-2.5 text-right tabular-nums text-folha-900/70">{o.visitas}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{o.contatos}</td>
              <td className="px-3 py-2.5 text-right tabular-nums text-folha-900/70">{pct(o.contatos, o.visitantes)}</td>
              <td className="px-5 py-2.5 text-right tabular-nums">{o.clientes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
