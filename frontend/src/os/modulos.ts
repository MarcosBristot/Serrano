/** Módulos do Serrano OS, na ordem do menu. ``fase``: quando a tela entra (ADR 0008). */
import {
  Activity, Briefcase, CalendarDays, MessagesSquare, CheckSquare, CreditCard, FileText, FolderKanban, Home, Workflow, Landmark, Megaphone, Settings, Users, type LucideIcon,
} from "lucide-react";

import type { Modulo } from "./tipos";

export interface InfoModulo {
  modulo: Modulo;
  rotulo: string;
  descricao: string;
  icone: LucideIcon;
  para: string;
  pronto: boolean;
  fase: number;
  /** Seção do menu. */
  grupo: Grupo;
}

export type Grupo = "dia" | "operacao" | "gestao";
export const GRUPOS: { id: Grupo; rotulo: string }[] = [
  { id: "dia", rotulo: "Meu dia" },
  { id: "operacao", rotulo: "Operação" },
  { id: "gestao", rotulo: "Gestão" },
];

export const MODULOS: InfoModulo[] = [
  { modulo: "inicio", rotulo: "Início", descricao: "Indicadores, pendências e resultados", icone: Home, para: "/", pronto: true, fase: 0, grupo: "dia" },
  { modulo: "inicio", rotulo: "Tarefas", descricao: "O que está com você e o que você pediu ao time", icone: CheckSquare, para: "/tarefas", pronto: true, fase: 2, grupo: "dia" },
  { modulo: "inicio", rotulo: "Agenda", descricao: "Prazos e reuniões no calendário", icone: CalendarDays, para: "/agenda", pronto: true, fase: 2, grupo: "dia" },
  { modulo: "inicio", rotulo: "Reuniões", descricao: "Pauta, ata e encaminhamentos do time", icone: MessagesSquare, para: "/reunioes", pronto: true, fase: 2, grupo: "dia" },
  { modulo: "comercial", rotulo: "Comercial", descricao: "Leads, oportunidades, propostas e funil", icone: Briefcase, para: "/comercial", pronto: true, fase: 1, grupo: "operacao" },
  { modulo: "comercial", rotulo: "Visitas do site", descricao: "Quantas pessoas acessaram o site e de onde vieram", icone: Megaphone, para: "/campanhas", pronto: true, fase: 1, grupo: "operacao" },
  { modulo: "clientes", rotulo: "Clientes", descricao: "Cadastro, histórico, contratos e relacionamento", icone: Users, para: "/clientes", pronto: true, fase: 1, grupo: "operacao" },
  { modulo: "projetos", rotulo: "Projetos", descricao: "Implantações, etapas, tarefas, responsáveis e prazos", icone: FolderKanban, para: "/projetos", pronto: true, fase: 2, grupo: "operacao" },
  { modulo: "projetos", rotulo: "Processos", descricao: "Modelos de trabalho que viram projeto com tarefas", icone: Workflow, para: "/processos", pronto: true, fase: 2, grupo: "operacao" },
  { modulo: "inicio", rotulo: "Atividades", descricao: "O que o time fez, em ordem", icone: Activity, para: "/atividades", pronto: true, fase: 2, grupo: "gestao" },
  { modulo: "assinaturas", rotulo: "Assinaturas", descricao: "Planos, mensalidades e vencimentos", icone: CreditCard, para: "/assinaturas", pronto: true, fase: 3, grupo: "gestao" },
  { modulo: "financeiro", rotulo: "Financeiro", descricao: "Receitas, despesas e indicadores", icone: Landmark, para: "/financeiro", pronto: true, fase: 3, grupo: "gestao" },
  { modulo: "documentos", rotulo: "Documentos", descricao: "Contratos, propostas e documentação técnica", icone: FileText, para: "/documentos", pronto: true, fase: 4, grupo: "gestao" },
  { modulo: "configuracoes", rotulo: "Configurações", descricao: "Equipe, permissões e auditoria", icone: Settings, para: "/configuracoes", pronto: true, fase: 0, grupo: "gestao" },
];
