"""Serrano OS: papéis, matriz de permissões e ajustes individuais."""

from __future__ import annotations

import uuid

import pytest

from sistemacampero.domain.errors import Invalido, Proibido
from sistemacampero.domain.gestao.acesso import (
    MATRIZ,
    Colaborador,
    Modulo,
    Nivel,
    PapelOS,
    modulo_da_entidade,
    permissoes_efetivas,
    validar_ajustes,
    validar_papeis,
)


def _col(*papeis: PapelOS, ajustes: dict[Modulo, Nivel] | None = None, ativo: bool = True):
    return Colaborador(
        id=uuid.uuid4(), email="a@serrano.dev", nome="A", papeis=papeis,
        ajustes=ajustes or {}, ativo=ativo,
    )  # fmt: skip


def test_matriz_cobre_todos_os_modulos() -> None:
    for papel in PapelOS:
        assert set(MATRIZ[papel]) == set(Modulo), papel


def test_admin_edita_tudo() -> None:
    col = _col(PapelOS.ADMIN)
    assert all(col.pode(m, Nivel.EDITAR) for m in Modulo)


def test_comercial_nao_ve_financeiro_nem_configuracoes() -> None:
    col = _col(PapelOS.COMERCIAL)
    assert col.pode(Modulo.COMERCIAL, Nivel.EDITAR)
    assert col.pode(Modulo.ASSINATURAS, Nivel.LER) and not col.pode(
        Modulo.ASSINATURAS, Nivel.EDITAR
    )
    assert not col.pode(Modulo.FINANCEIRO)
    with pytest.raises(Proibido) as e:
        col.exigir(Modulo.CONFIGURACOES)
    assert e.value.codigo == "OS_SEM_PERMISSAO"


def test_coo_soma_operacao_e_financeiro() -> None:
    """COO = operação + financeiro: vale o maior nível de cada módulo, sem configurações."""
    col = _col(PapelOS.OPERACAO, PapelOS.FINANCEIRO)
    assert col.pode(Modulo.FINANCEIRO, Nivel.EDITAR)
    assert col.pode(Modulo.ASSINATURAS, Nivel.EDITAR)
    assert col.pode(Modulo.PROJETOS, Nivel.EDITAR)  # da operação (financeiro só lê)
    assert col.pode(Modulo.CLIENTES, Nivel.EDITAR)
    assert col.pode(Modulo.COMERCIAL, Nivel.LER) and not col.pode(Modulo.COMERCIAL, Nivel.EDITAR)
    assert not col.pode(Modulo.CONFIGURACOES)


def test_ajuste_individual_sobrepoe_o_papel() -> None:
    efetivas = permissoes_efetivas(
        [PapelOS.OPERACAO], {Modulo.FINANCEIRO: Nivel.LER, Modulo.CLIENTES: Nivel.LER}
    )
    assert efetivas[Modulo.FINANCEIRO] is Nivel.LER  # sobe
    assert efetivas[Modulo.CLIENTES] is Nivel.LER  # desce


def test_inativo_nao_pode_nada() -> None:
    assert not _col(PapelOS.ADMIN, ativo=False).pode(Modulo.INICIO)


def test_validacoes() -> None:
    assert validar_papeis(["financeiro", "operacao", "financeiro"]) == [
        PapelOS.FINANCEIRO,
        PapelOS.OPERACAO,
    ]
    with pytest.raises(Invalido):
        validar_papeis([])
    with pytest.raises(Invalido):
        validar_papeis(["dono"])
    with pytest.raises(Invalido):
        validar_ajustes({"financeiro": "tudo"})
    with pytest.raises(Invalido):
        validar_ajustes({"rh": "ler"})
    assert modulo_da_entidade("conta") is Modulo.CLIENTES
    with pytest.raises(Invalido):
        modulo_da_entidade("planeta")
