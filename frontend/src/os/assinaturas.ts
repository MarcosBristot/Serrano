/** Tipos e rótulos das assinaturas (/api/v1/os/assinaturas). Valores sempre em centavos. */
import type { Forma, StatusLanc } from "./financeiro";

export type Ciclo = "mensal" | "trimestral" | "semestral" | "anual";
export type StatusAss = "teste" | "ativa" | "pausada" | "cancelada";

export interface Assinatura {
  id: string;
  conta_id: string;
  conta_nome: string;
  organizacao_id: string | null;
  plano: string;
  valor_centavos: number;
  ciclo: Ciclo;
  status: StatusAss;
  inicio: string;
  proxima_cobranca: string | null;
  fim: string | null;
  maquinas: number | null;
  forma: Forma | null;
  responsavel_id: string | null;
  responsavel_nome: string | null;
  observacao: string | null;
  cancelada_em: string | null;
  motivo_cancelamento: string | null;
  cobrancas_atrasadas: number;
  valor_atrasado: number;
  criado_em: string;
}
export interface Cobranca { id: string; descricao: string; valor_centavos: number; vencimento: string; status: StatusLanc; pago_em: string | null }
export interface ProdutoOrg { nome: string; plano_nome: string | null; status: string | null; maquinas_ativas: number; ultimo_envio_em: string | null }
export interface DetalheAss extends Assinatura { cobrancas: Cobranca[]; produto: ProdutoOrg | null }
export interface ResumoAss {
  mrr: number; ativas: number; teste: number; pausadas: number;
  novas_mes: number; canceladas_mes: number; renovar_30d: number;
  em_atraso: { qtd: number; valor: number };
  historico: { mes: string; mrr: number }[];
  planos: { plano: string; qtd: number; mrr: number }[];
}

export const MESES_DO_CICLO: Record<Ciclo, number> = { mensal: 1, trimestral: 3, semestral: 6, anual: 12 };
export const ROTULO_CICLO: Record<Ciclo, string> = { mensal: "Mensal", trimestral: "Trimestral", semestral: "Semestral", anual: "Anual" };
export const SUFIXO_CICLO: Record<Ciclo, string> = { mensal: "/mês", trimestral: "/trimestre", semestral: "/semestre", anual: "/ano" };
export const ROTULO_STATUS_ASS: Record<StatusAss, string> = { teste: "Em teste", ativa: "Ativa", pausada: "Pausada", cancelada: "Cancelada" };
export const TOM_STATUS_ASS = { teste: "info", ativa: "ok", pausada: "atencao", cancelada: "neutro" } as const;
