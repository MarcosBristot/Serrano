/** Módulos do Serrano OS, na ordem do menu. ``fase``: quando a tela entra (ADR 0008). */
import {
  Activity, Briefcase, CalendarDays, MessagesSquare, CheckSquare, CreditCard, FileText, FolderKanban, Home, Workflow, Landmark, Settings, Users, type LucideIcon,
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
}

export const MODULOS: InfoModulo[] = [
  { modulo: "inicio", rotulo: "Início", descricao: "Indicadores, pendências e resultados", icone: Home, para: "/", pronto: true, fase: 0 },
  { modulo: "inicio", rotulo: "Tarefas", descricao: "O que está com você e o que você pediu ao time", icone: CheckSquare, para: "/tarefas", pronto: true, fase: 2 },
  { modulo: "inicio", rotulo: "Agenda", descricao: "Prazos e reuniões no calendário", icone: CalendarDays, para: "/agenda", pronto: true, fase: 2 },
  { modulo: "inicio", rotulo: "Reuniões", descricao: "Pauta, ata e encaminhamentos do time", icone: MessagesSquare, para: "/reunioes", pronto: true, fase: 2 },
  { modulo: "comercial", rotulo: "Comercial", descricao: "Leads, oportunidades, propostas e funil", icone: Briefcase, para: "/comercial", pronto: true, fase: 1 },
  { modulo: "clientes", rotulo: "Clientes", descricao: "Cadastro, histórico, contratos e relacionamento", icone: Users, para: "/clientes", pronto: true, fase: 1 },
  { modulo: "projetos", rotulo: "Projetos", descricao: "Implantações, etapas, tarefas, responsáveis e prazos", icone: FolderKanban, para: "/projetos", pronto: true, fase: 2 },
  { modulo: "projetos", rotulo: "Processos", descricao: "Modelos de trabalho que viram projeto com tarefas", icone: Workflow, para: "/processos", pronto: true, fase: 2 },
  { modulo: "inicio", rotulo: "Atividades", descricao: "O que o time fez, em ordem", icone: Activity, para: "/atividades", pronto: true, fase: 2 },
  { modulo: "assinaturas", rotulo: "Assinaturas", descricao: "Planos, mensalidades e vencimentos", icone: CreditCard, para: "/assinaturas", pronto: false, fase: 3 },
  { modulo: "financeiro", rotulo: "Financeiro", descricao: "Receitas, despesas e indicadores", icone: Landmark, para: "/financeiro", pronto: false, fase: 3 },
  { modulo: "documentos", rotulo: "Documentos", descricao: "Contratos, propostas e documentação técnica", icone: FileText, para: "/documentos", pronto: false, fase: 4 },
  { modulo: "configuracoes", rotulo: "Configurações", descricao: "Equipe, permissões e auditoria", icone: Settings, para: "/configuracoes", pronto: true, fase: 0 },
];
