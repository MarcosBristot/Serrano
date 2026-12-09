/** Entrada do Serrano OS: o mesmo login do app, sem cadastro (a equipe é cadastrada pelo admin). */
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Lock, LogOut } from "lucide-react";
import { useState } from "react";

import { Marca } from "../componentes/Marca";
import { configuracaoOk, supabase } from "../lib/supabase";
import { useSessaoOs } from "./sessao";

const MENSAGENS: Record<string, string> = {
  "Invalid login credentials": "E-mail ou senha incorretos.",
  "Email not confirmed": "Confirme o seu e-mail pelo link que enviamos antes de entrar.",
};

function Moldura({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <Marca tamanho={30} className="text-broto-400" />
          <div className="mt-2 text-xs font-semibold uppercase tracking-[0.22em] text-folha-900/55">Serrano OS · gestão interna</div>
        </div>
        <div className="cartao p-6">{children}</div>
      </div>
    </div>
  );
}

export function Entrar() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);

  const entrar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
      if (error) throw new Error(MENSAGENS[error.message] ?? error.message);
    },
  });

  const recuperar = async () => {
    if (!email) return setAviso("Digite seu e-mail acima para receber o link.");
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
    setAviso(error ? error.message : "Enviamos um link de redefinição para o seu e-mail.");
  };

  return (
    <Moldura>
      <h1 className="text-xl font-extrabold">Entrar</h1>
      <p className="mt-1 text-sm text-folha-900/60">Use o mesmo login do painel da Serrano.</p>
      {!configuracaoOk && (
        <p className="mt-4 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-200">Configuração do Supabase ausente (.env.local).</p>
      )}
      <form
        className="mt-5 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          entrar.mutate();
        }}
      >
        <div>
          <label className="rotulo" htmlFor="email">E-mail</label>
          <input id="email" type="email" autoComplete="email" required className="campo" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="rotulo" htmlFor="senha">Senha</label>
          <input id="senha" type="password" autoComplete="current-password" required className="campo" value={senha} onChange={(e) => setSenha(e.target.value)} />
        </div>
        {entrar.error && <p className="text-sm text-rose-300">{(entrar.error as Error).message}</p>}
        {aviso && <p className="text-sm text-trigo-300">{aviso}</p>}
        <button className="btn-primario w-full" disabled={entrar.isPending}>
          {entrar.isPending ? "Entrando…" : "Entrar"} <ArrowRight size={16} />
        </button>
        <button type="button" onClick={recuperar} className="w-full text-center text-xs font-semibold text-folha-900/60 hover:text-folha-950">
          Esqueci a senha
        </button>
      </form>
    </Moldura>
  );
}

export function SemAcesso({ codigo }: { codigo?: string }) {
  const { sessao, sair } = useSessaoOs();
  const texto =
    codigo === "OS_INATIVO"
      ? "Seu acesso ao Serrano OS foi desativado. Fale com um administrador."
      : codigo === "OS_NAO_COLABORADOR"
        ? "Este login não faz parte da equipe da Serrano. Peça a um administrador para cadastrar o seu e-mail."
        : "Não foi possível falar com o servidor. Tente de novo em instantes.";
  return (
    <Moldura>
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-trigo-400/15 text-trigo-300 ring-1 ring-trigo-400/25"><Lock size={22} /></div>
      <h1 className="text-xl font-extrabold">Sem acesso</h1>
      <p className="mt-2 text-sm text-folha-900/70">{texto}</p>
      <p className="mt-3 truncate text-xs text-folha-900/50">{sessao?.user.email}</p>
      <button onClick={sair} className="btn-secundario mt-5 w-full"><LogOut size={16} /> Sair e usar outro login</button>
    </Moldura>
  );
}
