"""Serrano OS: regras das assinaturas (contrato comercial de cada cliente)."""

from __future__ import annotations

import calendar
from datetime import date
from enum import StrEnum


class Ciclo(StrEnum):
    MENSAL = "mensal"
    TRIMESTRAL = "trimestral"
    SEMESTRAL = "semestral"
    ANUAL = "anual"


class StatusAssinatura(StrEnum):
    TESTE = "teste"
    ATIVA = "ativa"
    PAUSADA = "pausada"
    CANCELADA = "cancelada"


MESES_DO_CICLO = {Ciclo.MENSAL: 1, Ciclo.TRIMESTRAL: 3, Ciclo.SEMESTRAL: 6, Ciclo.ANUAL: 12}
ROTULO_CICLO = {
    Ciclo.MENSAL: "mensal", Ciclo.TRIMESTRAL: "trimestral", Ciclo.SEMESTRAL: "semestral",
    Ciclo.ANUAL: "anual",
}  # fmt: skip


def mensal(valor_centavos: int, ciclo: Ciclo) -> int:
    """Valor equivalente por mês (para a receita recorrente mensal)."""
    return round(valor_centavos / MESES_DO_CICLO[ciclo])


def proxima_cobranca(atual: date, ciclo: Ciclo, dia: int) -> date:
    """Um ciclo depois, no dia de cobrança da assinatura (ajustado ao fim dos meses curtos)."""
    mes = atual.month - 1 + MESES_DO_CICLO[ciclo]
    ano, mes = atual.year + mes // 12, mes % 12 + 1
    return date(ano, mes, min(dia, calendar.monthrange(ano, mes)[1]))
