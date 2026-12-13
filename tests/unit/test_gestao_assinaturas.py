"""Serrano OS: datas de cobrança das assinaturas."""

from __future__ import annotations

from datetime import date

from sistemacampero.application.gestao.assinaturas import primeira_cobranca
from sistemacampero.domain.gestao.assinaturas import Ciclo, mensal, proxima_cobranca


def test_proxima_cobranca_respeita_o_dia_e_os_meses_curtos() -> None:
    assert proxima_cobranca(date(2027, 1, 31), Ciclo.MENSAL, 31) == date(2027, 2, 28)
    assert proxima_cobranca(date(2027, 2, 28), Ciclo.MENSAL, 31) == date(2027, 3, 31)
    assert proxima_cobranca(date(2027, 11, 15), Ciclo.TRIMESTRAL, 15) == date(2028, 2, 15)
    assert proxima_cobranca(date(2027, 8, 10), Ciclo.SEMESTRAL, 10) == date(2028, 2, 10)
    assert proxima_cobranca(date(2028, 2, 29), Ciclo.ANUAL, 29) == date(2029, 2, 28)


def test_primeira_cobranca_nao_cobra_o_passado_antigo() -> None:
    hoje = date(2027, 3, 20)
    assert primeira_cobranca(date(2026, 1, 5), Ciclo.MENSAL, hoje) == date(2027, 4, 5)
    assert primeira_cobranca(date(2026, 1, 25), Ciclo.MENSAL, hoje) == date(2027, 3, 25)
    assert primeira_cobranca(date(2027, 5, 1), Ciclo.MENSAL, hoje) == date(2027, 5, 1)
    # começou há poucos dias: cobra desde o início
    assert primeira_cobranca(date(2027, 3, 10), Ciclo.ANUAL, hoje) == date(2027, 3, 10)
    assert primeira_cobranca(date(2027, 2, 18), Ciclo.MENSAL, hoje) == date(2027, 2, 18)
    assert primeira_cobranca(date(2026, 6, 10), Ciclo.ANUAL, hoje) == date(2027, 6, 10)


def test_valor_mensal_equivalente() -> None:
    assert mensal(120000, Ciclo.ANUAL) == 10000
    assert mensal(30000, Ciclo.TRIMESTRAL) == 10000
    assert mensal(49900, Ciclo.MENSAL) == 49900
