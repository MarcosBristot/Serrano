"""Regras do financeiro do Serrano OS."""

from __future__ import annotations

from datetime import date

from sistemacampero.application.gestao.financeiro import brl
from sistemacampero.domain.gestao.financeiro import RecorrenciaFin, mes_de, proximo_vencimento


def test_proximo_vencimento_volta_ao_dia_original() -> None:
    fev = proximo_vencimento(RecorrenciaFin.MENSAL, date(2027, 1, 31))
    assert fev == date(2027, 2, 28)
    assert proximo_vencimento(RecorrenciaFin.MENSAL, fev, dia=31) == date(2027, 3, 31)
    assert proximo_vencimento(RecorrenciaFin.TRIMESTRAL, date(2026, 12, 10)) == date(2027, 3, 10)
    assert proximo_vencimento(RecorrenciaFin.ANUAL, date(2028, 2, 29)) == date(2029, 2, 28)


def test_mes_e_brl() -> None:
    assert mes_de(2026, 12) == (date(2026, 12, 1), date(2027, 1, 1))
    assert brl(123456789) == "R$ 1.234.567,89"
    assert brl(5) == "R$ 0,05"
