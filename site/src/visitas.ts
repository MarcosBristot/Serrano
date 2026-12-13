/**
 * Medição de audiência sem cookies (LGPD): conta a visita e de onde ela veio (campanha do link,
 * site anterior), sem identificar ninguém. A campanha fica só nesta aba (sessionStorage, some ao
 * fechar) para acompanhar o formulário de demonstração, se a pessoa decidir preenchê-lo.
 */
const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:8000/api/v1";
const CHAVE = "serrano.campanha";

export interface Campanha {
  fonte: string | null;
  meio: string | null;
  campanha: string | null;
  conteudo: string | null;
  referencia: string | null;
}

function daUrl(): Campanha | null {
  const p = new URLSearchParams(location.search);
  const fonte = p.get("utm_source");
  const campanha = p.get("utm_campaign");
  const referencia = document.referrer && !document.referrer.startsWith(location.origin) ? document.referrer : null;
  if (!fonte && !campanha && !referencia) return null;
  return { fonte, meio: p.get("utm_medium"), campanha, conteudo: p.get("utm_content"), referencia };
}

/** A primeira origem desta visita (o que trouxe a pessoa ao site). */
export function campanhaAtual(): Campanha | null {
  try {
    const salva = sessionStorage.getItem(CHAVE);
    if (salva) return JSON.parse(salva) as Campanha;
  } catch {
    // armazenamento bloqueado: segue só com a URL
  }
  return daUrl();
}

export function registrarVisita() {
  const nova = daUrl();
  let origem = nova;
  try {
    const salva = sessionStorage.getItem(CHAVE);
    if (salva) origem = JSON.parse(salva) as Campanha;
    else if (nova) sessionStorage.setItem(CHAVE, JSON.stringify(nova));
  } catch {
    // navegação privada: mede a visita mesmo assim
  }
  // Tira as marcas da campanha da barra de endereço (link mais limpo para compartilhar).
  if (nova && (nova.fonte || nova.campanha)) {
    const url = new URL(location.href);
    for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) url.searchParams.delete(k);
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  }
  fetch(`${API_URL}/site/visitas`, {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "1" },
    body: JSON.stringify({ pagina: location.pathname, ...(origem ?? {}) }),
  }).catch(() => undefined);
}
