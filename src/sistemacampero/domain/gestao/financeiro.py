"""Serrano OS: regras do financeiro (lançamentos a pagar e a receber)."""

from __future__ import annotations

import calendar
from datetime import date
from enum import StrEnum

from sistemacampero.domain.gestao.tarefas import _somar_meses


class TipoLancamento(StrEnum):
    RECEITA = "receita"
    DESPESA = "despesa"


class StatusLancamento(StrEnum):
    PENDENTE = "pendente"
    PAGO = "pago"
    CANCELADO = "cancelado"


class Forma(StrEnum):
    PIX = "pix"
    BOLETO = "boleto"
    CARTAO = "cartao"
    TRANSFERENCIA = "transferencia"
    DINHEIRO = "dinheiro"
    DEBITO = "debito"
    OUTRO = "outro"


class RecorrenciaFin(StrEnum):
    MENSAL = "mensal"
    TRIMESTRAL = "trimestral"
    ANUAL = "anual"


MESES = {RecorrenciaFin.MENSAL: 1, RecorrenciaFin.TRIMESTRAL: 3, RecorrenciaFin.ANUAL: 12}


def proximo_vencimento(
    recorrencia: RecorrenciaFin, vencimento: date, dia: int | None = None
) -> date:
    """Próximo período no mesmo dia; ``dia`` é o dia original da série, para que um vencimento
    no dia 31 volte ao 31 depois de passar por fevereiro."""
    proximo = _somar_meses(vencimento, MESES[recorrencia])
    alvo = min(dia or vencimento.day, calendar.monthrange(proximo.year, proximo.month)[1])
    return proximo.replace(day=alvo)


def mes_de(ano: int, mes: int) -> tuple[date, date]:
    """Primeiro dia do mês e primeiro dia do mês seguinte."""
    inicio = date(ano, mes, 1)
    return inicio, _somar_meses(inicio, 1)
