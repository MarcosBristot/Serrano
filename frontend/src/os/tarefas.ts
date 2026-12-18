/** Tipos e rótulos de tarefas, projetos e avisos (/api/v1/os/tarefas, /projetos, /notificacoes). */
export type StatusTarefa = "a_fazer" | "fazendo" | "revisao" | "feito" | "cancelada";
export type Prioridade = "baixa" | "media" | "alta" | "urgente";
export type Recorrencia = "diaria" | "semanal" | "quinzenal" | "mensal";
export type StatusProjeto = "ativo" | "pausado" | "concluido" | "arquivado";
export type Cor = "broto" | "trigo" | "ceu" | "rosa" | "terra" | "violeta";

export interface Tarefa {
  id: string;
  titulo: string;
  descricao: string | null;
  status: StatusTarefa;
  prioridade: Prioridade;
  responsavel_id: string | null;
  responsavel_nome: string | null;
  criado_por: string | null;
  criado_por_nome: string | null;
  projeto_id: string | null;
  projeto_nome: string | null;
  projeto_cor: Cor | null;
  conta_id: string | null;
  conta_nome: string | null;
  oportunidade_id: string | null;
  prazo: string | null;
  etiquetas: string[];
  recorrencia: Recorrencia | null;
  origem_id: string | null;
  concluida_em: string | null;
  reuniao_id: string | null;
  criado_em: string;
  atualizado_em: string;
  itens_total: number;
  itens_feitos: number;
  comentarios: number;
  anexos: number;
}

export interface Item { id: string; tarefa_id: string; texto: string; feito: boolean; ordem: number }
export interface TarefaDetalhe extends Tarefa { itens: Item[]; pode_editar: boolean }

export interface Projeto {
  id: string;
  nome: string;
  descricao: string | null;
  status: StatusProjeto;
  cor: Cor;
  responsavel_id: string | null;
  responsavel_nome: string | null;
  /** Todas as pessoas responsáveis; a primeira é o dono padrão das tarefas novas. */
  responsaveis: { id: string; nome: string }[];
  conta_id: string | null;
  conta_nome: string | null;
  prazo: string | null;
  criado_em: string;
  atualizado_em: string;
  tarefas_total: number;
  tarefas_feitas: number;
  tarefas_atrasadas: number;
}
export interface ProjetoDetalhe extends Projeto { tarefas: Tarefa[] }

export interface Notificacao { id: number; tipo: string; texto: string; link: string | null; lida_em: string | null; criado_em: string; autor_nome: string | null }

export interface ResumoTarefas {
  minhas_abertas: number;
  minhas_atrasadas: number;
  minhas_hoje: number;
  delegadas_abertas: number;
  time_abertas?: number;
  time_atrasadas?: number;
  sem_responsavel?: number;
  por_pessoa?: { id: string; nome: string; abertas: number; atrasadas: number; feitas_7d: number }[];
}

export const STATUS: StatusTarefa[] = ["a_fazer", "fazendo", "revisao", "feito", "cancelada"];
export const STATUS_QUADRO: StatusTarefa[] = ["a_fazer", "fazendo", "revisao", "feito"];
export const ROTULO_STATUS: Record<StatusTarefa, string> = {
  a_fazer: "A fazer", fazendo: "Fazendo", revisao: "Em revisão", feito: "Feito", cancelada: "Cancelada",
};
export const TOM_STATUS = { a_fazer: "neutro", fazendo: "info", revisao: "atencao", feito: "ok", cancelada: "neutro" } as const;

export const PRIORIDADES: Prioridade[] = ["urgente", "alta", "media", "baixa"];
export const ROTULO_PRIORIDADE: Record<Prioridade, string> = { urgente: "Urgente", alta: "Alta", media: "Média", baixa: "Baixa" };
export const COR_PRIORIDADE: Record<Prioridade, string> = {
  urgente: "text-rose-300", alta: "text-trigo-300", media: "text-sky-300", baixa: "text-folha-900/45",
};

export const ROTULO_RECORRENCIA: Record<Recorrencia, string> = {
  diaria: "Todo dia", semanal: "Toda semana", quinzenal: "A cada 15 dias", mensal: "Todo mês",
};

export const ROTULO_STATUS_PROJETO: Record<StatusProjeto, string> = {
  ativo: "Ativo", pausado: "Pausado", concluido: "Concluído", arquivado: "Arquivado",
};
export const CORES: Cor[] = ["broto", "trigo", "ceu", "rosa", "terra", "violeta"];
export const COR_PROJETO: Record<Cor, string> = {
  broto: "bg-broto-400", trigo: "bg-trigo-400", ceu: "bg-sky-400", rosa: "bg-rose-400", terra: "bg-orange-400", violeta: "bg-violet-400",
};

/** "hoje", "amanhã", "atrasada 3 dias", "12/12". */
export function prazoTexto(prazo: string | null, aberta = true): { texto: string; tom: string } | null {
  if (!prazo) return null;
  const hoje = new Date(new Date().toDateString());
  const d = new Date(prazo + "T00:00:00");
  const dias = Math.round((d.getTime() - hoje.getTime()) / 86_400_000);
  const curto = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  if (!aberta) return { texto: curto, tom: "text-folha-900/45" };
  if (dias < 0) return { texto: dias === -1 ? "venceu ontem" : `atrasada ${-dias} dias`, tom: "text-rose-300" };
  if (dias === 0) return { texto: "hoje", tom: "text-trigo-300" };
  if (dias === 1) return { texto: "amanhã", tom: "text-trigo-200/80" };
  if (dias < 7) return { texto: d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "") + " " + curto, tom: "text-folha-900/60" };
  return { texto: curto, tom: "text-folha-900/60" };
}

export const isoHoje = (somaDias = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + somaDias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// ------------------------------------------------------------------ processos e atividades
export interface Etapa {
  id?: string;
  titulo: string;
  descricao: string | null;
  responsavel_id: string | null;
  responsavel_nome?: string | null;
  dias_prazo: number | null;
  prioridade: Prioridade;
  itens: string[];
}
export interface ResumoModelo { id: string; nome: string; descricao: string | null; cor: Cor; ativo: boolean; etapas: number; usos: number; em_andamento: number }
export interface Modelo { id: string; nome: string; descricao: string | null; cor: Cor; ativo: boolean; etapas: Etapa[] }

export interface Atividade {
  id: number;
  entidade: string;
  entidade_id: string;
  tipo: "nota" | "ligacao" | "reuniao" | "email" | "whatsapp" | "mudanca" | "sistema";
  texto: string;
  criado_em: string;
  autor_id: string | null;
  autor_nome: string | null;
  alvo_nome: string | null;
}

export function linkDaEntidade(entidade: string, id: string): string | null {
  switch (entidade) {
    case "tarefa": return `/tarefas?t=${id}`;
    case "projeto": return `/projetos/${id}`;
    case "conta": return `/clientes/${id}`;
    case "oportunidade": return "/comercial";
    case "colaborador": return "/configuracoes";
    case "reuniao": return `/reunioes/${id}`;
    case "lancamento": return "/financeiro";
    case "documento": return `/documentos/${id}`;
    default: return null;
  }
}
export const ROTULO_ENTIDADE: Record<string, string> = {
  tarefa: "Tarefa", projeto: "Projeto", reuniao: "Reunião", conta: "Cliente", oportunidade: "Oportunidade", colaborador: "Equipe", lancamento: "Financeiro", documento: "Documento",
};

// ------------------------------------------------------------------ reuniões
export interface Reuniao {
  id: string;
  titulo: string;
  inicio: string;
  duracao_min: number;
  local: string | null;
  participantes: string[];
  participantes_nomes: string[];
  pauta: string | null;
  ata: string | null;
  conta_id: string | null;
  conta_nome: string | null;
  projeto_id: string | null;
  projeto_nome: string | null;
  criado_por: string | null;
  criado_por_nome: string | null;
  atualizado_em: string;
  encaminhamentos: number;
  encaminhamentos_feitos: number;
}
export interface ReuniaoDetalhe extends Reuniao { tarefas: Tarefa[]; pode_editar: boolean }

/** "2026-12-10T14:00" (horário local) para o campo datetime-local. */
export const paraCampoDataHora = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
export const horaCurta = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
