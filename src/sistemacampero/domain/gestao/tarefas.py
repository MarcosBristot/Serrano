"""Serrano OS: tarefas do time, projetos e recorrência."""

from __future__ import annotations

import calendar
from collections.abc import Callable
from datetime import date, timedelta
from enum import StrEnum
from uuid import UUID

from sistemacampero.domain.gestao.acesso import Colaborador, Modulo, Nivel


class StatusTarefa(StrEnum):
    A_FAZER = "a_fazer"
    FAZENDO = "fazendo"
    REVISAO = "revisao"
    FEITO = "feito"
    CANCELADA = "cancelada"

    @property
    def aberta(self) -> bool:
        return self not in (StatusTarefa.FEITO, StatusTarefa.CANCELADA)


class Prioridade(StrEnum):
    BAIXA = "baixa"
    MEDIA = "media"
    ALTA = "alta"
    URGENTE = "urgente"


class Recorrencia(StrEnum):
    DIARIA = "diaria"
    SEMANAL = "semanal"
    QUINZENAL = "quinzenal"
    MENSAL = "mensal"


class StatusProjeto(StrEnum):
    ATIVO = "ativo"
    PAUSADO = "pausado"
    CONCLUIDO = "concluido"
    ARQUIVADO = "arquivado"


ROTULO_STATUS: dict[StatusTarefa, str] = {
    StatusTarefa.A_FAZER: "A fazer",
    StatusTarefa.FAZENDO: "Fazendo",
    StatusTarefa.REVISAO: "Em revisão",
    StatusTarefa.FEITO: "Feito",
    StatusTarefa.CANCELADA: "Cancelada",
}


def _somar_meses(d: date, meses: int) -> date:
    mes = d.month - 1 + meses
    ano = d.year + mes // 12
    mes = mes % 12 + 1
    return date(ano, mes, min(d.day, calendar.monthrange(ano, mes)[1]))


def proximo_prazo(recorrencia: Recorrencia, prazo: date | None, hoje: date) -> date:
    """Prazo da próxima ocorrência. Conta a partir do prazo anterior (o ritmo não escorrega
    quando alguém conclui atrasado), mas nunca cai no passado."""
    base = prazo or hoje
    passos: dict[Recorrencia, Callable[[date], date]] = {
        Recorrencia.DIARIA: lambda d: d + timedelta(days=1),
        Recorrencia.SEMANAL: lambda d: d + timedelta(weeks=1),
        Recorrencia.QUINZENAL: lambda d: d + timedelta(weeks=2),
        Recorrencia.MENSAL: lambda d: _somar_meses(d, 1),
    }
    passo = passos[recorrencia]
    proximo = passo(base)
    while proximo <= hoje:
        proximo = passo(proximo)
    return proximo


def pode_mexer_na_tarefa(
    quem: Colaborador, responsavel_id: UUID | None, criado_por: UUID | None
) -> bool:
    """Quem edita projetos mexe em qualquer tarefa; os demais, nas que criaram ou receberam."""
    return quem.pode(Modulo.PROJETOS, Nivel.EDITAR) or quem.id in (responsavel_id, criado_por)


def pode_ver_tarefa(
    quem: Colaborador, responsavel_id: UUID | None, criado_por: UUID | None
) -> bool:
    return quem.pode(Modulo.PROJETOS, Nivel.LER) or quem.id in (responsavel_id, criado_por)
