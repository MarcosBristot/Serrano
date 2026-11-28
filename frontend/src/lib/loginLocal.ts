/**
 * Login offline (apresentação sem internet).
 *
 * `sistemacampero login-local --email ...` gera um link `http://localhost:5173/#login-local=<token>`.
 * O painel guarda o token, limpa o endereço e o usa no lugar da sessão do Supabase até expirar.
 */
const CHAVE = "serrano.login_local";

export interface TokenLocal {
  token: string;
  sub: string;
  email: string | null;
  exp: number; // segundos desde 1970
}

function decodificar(token: string): TokenLocal {
  const parte = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const claims = JSON.parse(atob(parte)) as { sub: string; email?: string; exp: number };
  return { token, sub: claims.sub, email: claims.email ?? null, exp: claims.exp };
}

/** Lê `#login-local=...` do endereço (uma vez, ao abrir o painel) e tira o token da barra. */
export function capturarDoEndereco(): void {
  const achado = window.location.hash.match(/login-local=([^&]+)/);
  if (!achado) return;
  try {
    localStorage.setItem(CHAVE, JSON.stringify(decodificar(achado[1])));
  } catch {
    // link quebrado: segue para o login normal
  }
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

export function tokenLocal(): TokenLocal | null {
  const bruto = localStorage.getItem(CHAVE);
  if (!bruto) return null;
  try {
    const t = JSON.parse(bruto) as TokenLocal;
    if (t.exp * 1000 > Date.now()) return t;
  } catch {
    // valor inválido: descarta
  }
  localStorage.removeItem(CHAVE);
  return null;
}

export function sairLocal(): void {
  localStorage.removeItem(CHAVE);
}
