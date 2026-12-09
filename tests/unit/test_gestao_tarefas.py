"""Regras de tarefas do Serrano OS: recorrência e quem mexe em quê."""

from __future__ import annotations

import uuid
from datetime import date

import pytest

from sistemacampero.domain.gestao.acesso import Colaborador, PapelOS
from sistemacampero.domain.gestao.tarefas import (
    Recorrencia,
    pode_mexer_na_tarefa,
    pode_ver_tarefa,
    proximo_prazo,
)

HOJE = date(2026, 12, 9)


@pytest.mark.parametrize(
    ("rec", "prazo", "esperado"),
    [
        (Recorrencia.SEMANAL, date(2026, 12, 7), date(2026, 12, 14)),
        (
            Recorrencia.SEMANAL,
            date(2026, 11, 23),
            date(2026, 12, 14),
        ),  # atrasada: não cai no passado
        (Recorrencia.DIARIA, None, date(2026, 12, 10)),
        (Recorrencia.QUINZENAL, date(2026, 12, 9), date(2026, 12, 23)),
        (Recorrencia.MENSAL, date(2026, 12, 31), date(2027, 1, 31)),
        (Recorrencia.MENSAL, date(2027, 1, 31), date(2027, 2, 28)),  # fim de mês
    ],
)
def test_proximo_prazo(rec: Recorrencia, prazo: date | None, esperado: date) -> None:
    assert proximo_prazo(rec, prazo, HOJE) == esperado


def _col(*papeis: PapelOS) -> Colaborador:
    return Colaborador(uuid.uuid4(), "x@serrano.dev", "X", papeis, {}, True, None)


def test_quem_mexe_na_tarefa() -> None:
    fin = _col(PapelOS.FINANCEIRO)  # projetos: só ler
    dev = _col(PapelOS.OPERACAO)  # projetos: editar
    outro = uuid.uuid4()
    assert pode_mexer_na_tarefa(dev, outro, outro)
    assert not pode_mexer_na_tarefa(fin, outro, outro)
    assert pode_mexer_na_tarefa(fin, fin.id, outro)  # responsável
    assert pode_mexer_na_tarefa(fin, outro, fin.id)  # criador
    assert pode_ver_tarefa(fin, outro, outro)
