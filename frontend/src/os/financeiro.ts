/** Tipos e rótulos do financeiro (/api/v1/os/financeiro). Valores sempre em centavos. */
export type TipoLanc = "receita" | "despesa";
export type StatusLanc = "pendente" | "pago" | "cancelado";
export type Forma = "pix" | "boleto" | "cartao" | "transferencia" | "dinheiro" | "debito" | "outro";
export type RecorrenciaFin = "mensal" | "trimestral" | "anual";

export interface Categoria { id: string; nome: string; tipo: TipoLanc; ativo: boolean }
export interface Lancamento {
  id: string;
  tipo: TipoLanc;
  descricao: string;
  valor_centavos: number;
  vencimento: string;
  status: StatusLanc;
  pago_em: string | null;
  categoria_id: string | null;
  categoria_nome: string | null;
  conta_id: string | null;
  conta_nome: string | null;
  forma: Forma | null;
  recorrencia: RecorrenciaFin | null;
  origem_id: string | null;
  observacao: string | null;
  criado_por_nome: string | null;
  criado_em: string;
}
export interface ResumoFin {
  receitas: number; despesas: number; recebido: number; pago: number;
  atrasados: { receber_qtd: number; receber: number; pagar_qtd: number; pagar: number };
  categorias: { tipo: TipoLanc; nome: string; total: number }[];
  meses: { mes: string; receitas: number; despesas: number }[];
}

export const brl = (centavos: number | null | undefined) =>
  centavos == null ? "—" : (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "1.234,56" ou "1234.56" → centavos; null se inválido. */
export function paraCentavos(texto: string): number | null {
  const limpo = texto.replace(/[^\d,.-]/g, "");
  if (!limpo) return null;
  const normal = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  const v = Math.round(Number(normal) * 100);
  return Number.isFinite(v) && v > 0 ? v : null;
}
export const deCentavos = (c: number) => (c / 100).toFixed(2).replace(".", ",");

export const ROTULO_FORMA: Record<Forma, string> = {
  pix: "Pix", boleto: "Boleto", cartao: "Cartão", transferencia: "Transferência", dinheiro: "Dinheiro", debito: "Débito automático", outro: "Outro",
};
export const ROTULO_RECORRENCIA_FIN: Record<RecorrenciaFin, string> = { mensal: "Todo mês", trimestral: "A cada 3 meses", anual: "Todo ano" };
export const ROTULO_STATUS_LANC: Record<StatusLanc, string> = { pendente: "Pendente", pago: "Pago", cancelado: "Cancelado" };
