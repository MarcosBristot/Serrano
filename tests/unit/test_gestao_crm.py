"""Regras do funil do Serrano OS: estágio da conta, documento e UF."""

from __future__ import annotations

import pytest

from sistemacampero.domain.errors import Invalido
from sistemacampero.domain.gestao.crm import (
    PROBABILIDADE,
    Estagio,
    Etapa,
    estagio_apos_etapa,
    normalizar_documento,
    normalizar_uf,
)


@pytest.mark.parametrize(
    ("atual", "etapa", "esperado"),
    [
        (Estagio.LEAD, Etapa.NOVO, Estagio.LEAD),
        (Estagio.LEAD, Etapa.DEMONSTRACAO, Estagio.NEGOCIACAO),
        (Estagio.LEAD, Etapa.GANHA, Estagio.CLIENTE),
        (Estagio.NEGOCIACAO, Etapa.PERDIDA, Estagio.NEGOCIACAO),
        (Estagio.CLIENTE, Etapa.QUALIFICADO, Estagio.CLIENTE),  # upsell não rebaixa
        (Estagio.INATIVO, Etapa.GANHA, Estagio.CLIENTE),  # reativação
    ],
)
def test_estagio_da_conta_segue_o_funil(atual: Estagio, etapa: Etapa, esperado: Estagio) -> None:
    assert estagio_apos_etapa(atual, etapa) is esperado


def test_probabilidade_cresce_ate_ganhar() -> None:
    abertas = [PROBABILIDADE[e] for e in Etapa if e.aberta]
    assert abertas == sorted(abertas) and PROBABILIDADE[Etapa.GANHA] == 100


def test_documento_e_uf() -> None:
    assert normalizar_documento("123.456.789-09") == "12345678909"
    assert normalizar_documento("  ") is None
    with pytest.raises(Invalido):
        normalizar_documento("12345")
    assert normalizar_uf(" rs ") == "RS"
    with pytest.raises(Invalido):
        normalizar_uf("RGS")
