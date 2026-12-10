/** Rede de segurança da interface: recarrega após publicação nova e mostra erro amigável. */
import { Component, type ErrorInfo, type ReactNode } from "react";

const CHAVE = "os:recarregou";

/** Depois de uma publicação, abas abertas pedem arquivos antigos; recarregar uma vez resolve. */
export function recarregarSeVersaoNova(erro: unknown): boolean {
  const msg = String((erro as Error)?.message ?? erro);
  const deVersao = /dynamically imported module|Importing a module script failed|error loading dynamically|Failed to fetch dynamically/i.test(msg);
  if (!deVersao) return false;
  const ultima = Number(sessionStorage.getItem(CHAVE) ?? 0);
  if (Date.now() - ultima < 30_000) return false;
  sessionStorage.setItem(CHAVE, String(Date.now()));
  window.location.reload();
  return true;
}

export function instalarRecarga() {
  window.addEventListener("vite:preloadError", (e) => {
    if (recarregarSeVersaoNova((e as Event & { payload?: unknown }).payload ?? "dynamically imported module")) e.preventDefault();
  });
}

export class Falha extends Component<{ children: ReactNode }, { erro: unknown }> {
  state = { erro: null as unknown };

  static getDerivedStateFromError(erro: unknown) {
    return { erro };
  }

  componentDidCatch(erro: unknown, info: ErrorInfo) {
    if (!recarregarSeVersaoNova(erro)) console.error(erro, info.componentStack);
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="grid min-h-[60vh] place-items-center px-4">
        <div className="cartao max-w-md p-6 text-center">
          <h1 className="text-lg font-bold">Algo deu errado nesta tela</h1>
          <p className="mt-2 text-sm text-folha-900/65">Recarregue a página. Se continuar, avise o time com o que você estava fazendo.</p>
          <div className="mt-5 flex justify-center gap-2">
            <button className="btn-secundario" onClick={() => { this.setState({ erro: null }); window.history.back(); }}>Voltar</button>
            <button className="btn-primario" onClick={() => window.location.reload()}>Recarregar</button>
          </div>
        </div>
      </div>
    );
  }
}
