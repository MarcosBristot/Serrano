"""Bolicho no PostGIS real: excluir comentários e contatos registrados à mão."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integracao.apoio import Conn
from tests.integracao.test_gestao_tarefas import _pessoa

pytestmark = pytest.mark.integracao


def test_excluir_comentario(client: TestClient, admin: Conn, container: Any) -> None:
    ceo = _pessoa(client, admin, "Marcos", ["admin"])
    joao = _pessoa(client, admin, "Joao", ["operacao"])
    ana = _pessoa(client, admin, "Ana", ["operacao"])
    t = client.post(
        "/api/v1/os/tarefas", json={"titulo": "Visitar fazenda", "responsavel_id": joao["id"]},
        headers=ceo["h"],
    ).json()  # fmt: skip
    url = f"/api/v1/os/tarefas/{t['id']}/comentarios"
    meu = client.post(url, json={"texto": "Senha do cliente: 1234"}, headers=joao["h"]).json()
    do_ceo = client.post(url, json={"texto": "Leva o contrato."}, headers=ceo["h"]).json()
    tarefa = client.get(f"/api/v1/os/tarefas/{t['id']}", headers=ceo["h"]).json()
    assert tarefa["comentarios"] == 2

    # outra pessoa sem ser admin não exclui o comentário de ninguém
    r = client.delete(f"/api/v1/os/historico/{meu['id']}", headers=ana["h"])
    assert r.status_code == 403
    r = client.delete(f"/api/v1/os/historico/{do_ceo['id']}", headers=joao["h"])
    assert r.status_code == 403
    assert r.json()["code"] == "OS_SEM_PERMISSAO"

    # quem escreveu exclui o seu: o texto some e fica a marca de excluído
    r = client.delete(f"/api/v1/os/historico/{meu['id']}", headers=joao["h"])
    assert r.status_code == 204, r.text
    hist = client.get(f"/api/v1/os/historico/tarefa/{t['id']}", headers=ceo["h"]).json()
    excluido = next(h for h in hist if h["id"] == meu["id"])
    assert excluido["texto"] == "" and excluido["excluido_em"] is not None
    assert excluido["excluido_por_nome"] == "Joao"
    assert "1234" not in str(hist)
    tarefa = client.get(f"/api/v1/os/tarefas/{t['id']}", headers=ceo["h"]).json()
    assert tarefa["comentarios"] == 1
    feed = client.get("/api/v1/os/atividades", headers=ceo["h"]).json()
    assert all(a["id"] != meu["id"] for a in feed)

    # excluir de novo não dá erro; admin exclui o de qualquer um
    assert client.delete(f"/api/v1/os/historico/{meu['id']}", headers=joao["h"]).status_code == 204
    assert (
        client.delete(f"/api/v1/os/historico/{do_ceo['id']}", headers=ceo["h"]).status_code == 204
    )

    # registros automáticos (criação da tarefa etc.) ficam
    automatico = next(h for h in hist if h["tipo"] in ("mudanca", "sistema"))
    r = client.delete(f"/api/v1/os/historico/{automatico['id']}", headers=ceo["h"])
    assert r.status_code == 403
    assert r.json()["code"] == "OS_HISTORICO_AUTOMATICO"
    assert client.delete("/api/v1/os/historico/999999999", headers=ceo["h"]).status_code == 404
