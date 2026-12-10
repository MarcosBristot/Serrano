/** Tipos e rótulos dos documentos do OS (/api/v1/os/documentos). */
import {
  Briefcase, FileSignature, FileText, Folder, Landmark, Megaphone, Scale, Users, Workflow, Wrench, type LucideIcon,
} from "lucide-react";

export type Pasta = "geral" | "contratos" | "propostas" | "financeiro" | "juridico" | "processos" | "tecnico" | "marketing" | "pessoas";

export const PASTAS: { id: Pasta; rotulo: string; icone: LucideIcon }[] = [
  { id: "geral", rotulo: "Geral", icone: Folder },
  { id: "contratos", rotulo: "Contratos", icone: FileSignature },
  { id: "propostas", rotulo: "Propostas", icone: Briefcase },
  { id: "financeiro", rotulo: "Financeiro", icone: Landmark },
  { id: "juridico", rotulo: "Jurídico", icone: Scale },
  { id: "processos", rotulo: "Processos e manuais", icone: Workflow },
  { id: "tecnico", rotulo: "Técnico", icone: Wrench },
  { id: "marketing", rotulo: "Marketing", icone: Megaphone },
  { id: "pessoas", rotulo: "Pessoas", icone: Users },
];
export const ROTULO_PASTA = Object.fromEntries(PASTAS.map((p) => [p.id, p.rotulo])) as Record<Pasta, string>;
export const ICONE_PAGINA = FileText;

export interface Documento {
  id: string;
  titulo: string;
  tipo: "arquivo" | "pagina";
  pasta: Pasta;
  descricao: string | null;
  conta_id: string | null;
  conta_nome: string | null;
  projeto_id: string | null;
  projeto_nome: string | null;
  validade: string | null;
  restrito: boolean;
  versao_atual: number;
  criado_por: string | null;
  criado_por_nome: string | null;
  atualizado_por_nome: string | null;
  criado_em: string;
  atualizado_em: string;
  nome_arquivo: string | null;
  content_type: string | null;
  tamanho: number | null;
}
export interface Versao {
  numero: number; nome_arquivo: string; content_type: string; tamanho: number; nota: string | null;
  criado_em: string; enviado_por_nome: string | null;
}
export interface DocumentoDetalhe extends Documento {
  conteudo: string | null;
  versoes: Versao[];
  pode_editar: boolean;
  pode_remover: boolean;
}
export interface ListaDocumentos { itens: Documento[]; pastas: Partial<Record<Pasta, number>> }

export function tamanho(n: number | null | undefined): string {
  if (n == null) return "";
  if (n < 1024) return `${n} B`;
  const kb = n / 1024;
  return (kb < 1024 ? `${kb.toFixed(1)} KB` : `${(kb / 1024).toFixed(1)} MB`).replace(".", ",");
}

/** Extensão curta para o selo do arquivo (PDF, DOCX…). */
export const extensao = (nome: string | null) => (nome?.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? "").toUpperCase();

/** Dá para abrir no navegador (senão, só baixar). */
export const visualizavel = (tipo: string | null) => !!tipo && (tipo === "application/pdf" || tipo.startsWith("image/") || tipo.startsWith("text/"));

export const LIMITE_MB = 50;

/** Situação da validade: vencido, vence em até 30 dias ou ok. */
export function situacaoValidade(validade: string | null): "vencido" | "vencendo" | "ok" | null {
  if (!validade) return null;
  const hoje = new Date().toLocaleDateString("sv-SE");
  if (validade < hoje) return "vencido";
  const limite = new Date(Date.now() + 30 * 86_400_000).toLocaleDateString("sv-SE");
  return validade <= limite ? "vencendo" : "ok";
}
/** Data (YYYY-MM-DD) ou instante (timestamp) em dd/mm/aaaa no fuso local. */
export const dataBr = (iso: string) =>
  iso.length > 10 ? new Date(iso).toLocaleDateString("pt-BR") : iso.split("-").reverse().join("/");
