/** Tipos e rótulos de clientes e comercial (/api/v1/os/contas, /funil, /oportunidades). */
export type Estagio = "lead" | "negociacao" | "cliente" | "inativo";
export type Origem = "site" | "indicacao" | "evento" | "prospeccao" | "app" | "outro";
export type Etapa = "novo" | "qualificado" | "demonstracao" | "proposta" | "negociacao" | "ganha" | "perdida";

export interface Conta {
  id: string;
  nome: string;
  documento: string | null;
  email: string | null;
  telefone: string | null;
  cidade: string | null;
  uf: string | null;
  hectares: number | null;
  maquinas: number | null;
  marcas: string[];
  estagio: Estagio;
  origem: Origem;
  observacoes: string | null;
  responsavel_id: string | null;
  responsavel_nome: string | null;
  organizacao_id: string | null;
  organizacao_nome: string | null;
  criado_em: string;
  atualizado_em: string;
  oportunidades_abertas?: number;
  ultima_interacao_em?: string | null;
}

export interface Pessoa {
  id: string;
  conta_id: string;
  nome: string;
  cargo: string | null;
  telefone: string | null;
  email: string | null;
  principal: boolean;
}

export interface Oportunidade {
  id: string;
  conta_id: string;
  conta_nome: string;
  titulo: string;
  etapa: Etapa;
  plano_codigo: string | null;
  plano_nome: string | null;
  ciclo: "mensal" | "anual" | null;
  maquinas: number | null;
  valor_mensal_centavos: number | null;
  previsao_fechamento: string | null;
  motivo_perda: string | null;
  origem: Origem;
  responsavel_id: string | null;
  responsavel_nome: string | null;
  fechada_em: string | null;
  criado_em: string;
  atualizado_em: string;
}

export interface OrgProduto {
  organizacao_id: string;
  nome: string;
  criado_em: string;
  plano_codigo: string | null;
  plano_nome: string | null;
  status: string | null;
  fim: string | null;
  maquinas_ativas: number;
  envios: number;
  ultimo_envio_em: string | null;
  alertas_abertos: number;
  usuarios: number;
  conta_id: string | null;
}

export interface Ficha extends Conta {
  pessoas: Pessoa[];
  oportunidades: Oportunidade[];
  produto: OrgProduto | null;
}

export interface Funil {
  etapas: { etapa: Etapa; rotulo: string; probabilidade: number }[];
  oportunidades: Oportunidade[];
  total_mensal_centavos: number;
  ponderado_mensal_centavos: number;
}

export interface Plano {
  codigo: string;
  nome: string;
  max_maquinas: number;
  preco_mensal_centavos: number;
  preco_anual_centavos: number | null;
  sob_consulta: boolean;
}

export interface Responsavel { id: string; nome: string }

export const ESTAGIOS: Estagio[] = ["lead", "negociacao", "cliente", "inativo"];
export const ROTULO_ESTAGIO: Record<Estagio, string> = {
  lead: "Lead", negociacao: "Em negociação", cliente: "Cliente", inativo: "Inativo",
};
export const TOM_ESTAGIO = { lead: "info", negociacao: "atencao", cliente: "ok", inativo: "neutro" } as const;

export const ORIGENS: Origem[] = ["site", "indicacao", "evento", "prospeccao", "app", "outro"];
export const ROTULO_ORIGEM_CRM: Record<Origem, string> = {
  site: "Site", indicacao: "Indicação", evento: "Evento", prospeccao: "Prospecção", app: "App", outro: "Outro",
};

export const ETAPAS_ABERTAS: Etapa[] = ["novo", "qualificado", "demonstracao", "proposta", "negociacao"];
export const ROTULO_ETAPA: Record<Etapa, string> = {
  novo: "Novo", qualificado: "Qualificado", demonstracao: "Demonstração", proposta: "Proposta",
  negociacao: "Negociação", ganha: "Ganha", perdida: "Perdida",
};

export const reais = (centavos: number | null | undefined) =>
  centavos == null ? "—" : (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** Texto de input → número (ou null quando vazio). */
export const numOuNulo = (v: string) => (v.trim() === "" ? null : Number(v));
