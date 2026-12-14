/** Tipos da API do Serrano OS (/api/v1/os/*). */
export type Nivel = "nenhum" | "ler" | "editar";
export type PapelOS = "admin" | "comercial" | "operacao" | "financeiro";
export type Modulo =
  | "inicio"
  | "comercial"
  | "clientes"
  | "projetos"
  | "assinaturas"
  | "documentos"
  | "financeiro"
  | "configuracoes";

export interface Eu {
  id: string;
  nome: string;
  email: string;
  papeis: PapelOS[];
  permissoes: Record<Modulo, Nivel>;
}

export interface Colaborador {
  id: string;
  nome: string;
  email: string;
  papeis: PapelOS[];
  ajustes: Partial<Record<Modulo, Nivel>>;
  permissoes: Record<Modulo, Nivel>;
  ativo: boolean;
  vinculado: boolean;
  ultimo_acesso_em: string | null;
  criado_em: string;
}

export interface PapelPadrao {
  papel: PapelOS;
  rotulo: string;
  permissoes: Record<Modulo, Nivel>;
}

export interface RegistroHistorico {
  id: number;
  tipo: "nota" | "ligacao" | "reuniao" | "email" | "whatsapp" | "mudanca" | "sistema";
  texto: string;
  dados: Record<string, unknown>;
  autor_id: string | null;
  autor_nome: string | null;
  criado_em: string;
  excluido_em: string | null;
  excluido_por_nome: string | null;
}

export interface RegistroAuditoria {
  id: number;
  acao: string;
  recurso_tipo: string | null;
  recurso_id: string | null;
  ator_nome: string | null;
  ip: string | null;
  criado_em: string;
}

export const ROTULO_PAPEL: Record<PapelOS, string> = {
  admin: "Administrador",
  comercial: "Comercial",
  operacao: "Operação",
  financeiro: "Financeiro",
};

export const ROTULO_NIVEL: Record<Nivel, string> = { nenhum: "Sem acesso", ler: "Ver", editar: "Editar" };
