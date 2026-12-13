"""Serrano OS no PostGIS real: arquivos anexados às tarefas e a entrega para revisão."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integracao.apoio import Conn
from tests.integracao.test_gestao_tarefas import _avisos, _pessoa

pytestmark = pytest.mark.integracao


def test_entrega_com_arquivo(client: TestClient, admin: Conn, container: Any) -> None:
    ceo = _pessoa(client, admin, "Marcos", ["admin"])
    joao = _pessoa(client, admin, "Joao", ["operacao"])
    fin = _pessoa(client, admin, "Fin", ["financeiro"])
    r = client.post(
        "/api/v1/os/tarefas",
        json={"titulo": "Relatório da safra", "responsavel_id": joao["id"],
              "prazo": (date.today() + timedelta(days=3)).isoformat()},
        headers=ceo["h"],
    )  # fmt: skip
    t = r.json()
    url = f"/api/v1/os/tarefas/{t['id']}/anexos"

    # quem não é da tarefa nem edita projetos não anexa
    r = client.post(
        url, files={"arquivo": ("x.pdf", b"%PDF x", "application/pdf")}, headers=fin["h"]
    )
    assert r.status_code == 403

    # o responsável anexa um rascunho: quem pediu é avisado, a tarefa não muda
    r = client.post(
        url, files={"arquivo": ("rascunho.docx", b"PK rascunho", "application/octet-stream")},
        headers=joao["h"],
    )  # fmt: skip
    assert r.status_code == 201, r.text
    assert (
        client.get(f"/api/v1/os/tarefas/{t['id']}", headers=ceo["h"]).json()["status"] == "a_fazer"
    )
    assert any("anexou um arquivo em: Relatório da safra" in a for a in _avisos(client, ceo))

    # entrega: vai para revisão e avisa quem pediu
    r = client.post(
        url,
        files={"arquivo": ("Relatório final.pdf", b"%PDF-1.4 final", "application/pdf")},
        data={"entregar": "true", "nota": "Segue a versão final."},
        headers=joao["h"],
    )  # fmt: skip
    assert r.status_code == 201, r.text
    doc = r.json()
    assert doc["tarefa_id"] == t["id"] and doc["titulo"] == "Relatório final"
    tarefa = client.get(f"/api/v1/os/tarefas/{t['id']}", headers=ceo["h"]).json()
    assert tarefa["status"] == "revisao"
    assert any("mandou para revisão: Relatório da safra" in a for a in _avisos(client, ceo))

    # anexos da tarefa, na ordem do mais novo; contagem na lista
    anexos = client.get(url, headers=ceo["h"]).json()
    assert [a["nome_arquivo"] for a in anexos] == ["Relatório final.pdf", "rascunho.docx"]
    lista = client.get("/api/v1/os/tarefas", params={"escopo": "todas"}, headers=ceo["h"]).json()
    assert next(x for x in lista if x["id"] == t["id"])["anexos"] == 2
    # o arquivo baixa como documento comum e o histórico da tarefa registra a entrega
    r = client.get(f"/api/v1/os/documentos/{doc['id']}/arquivo", headers=ceo["h"])
    assert r.status_code == 200 and r.content == b"%PDF-1.4 final"
    hist = client.get(f"/api/v1/os/historico/tarefa/{t['id']}", headers=ceo["h"]).json()
    assert any("entregou Relatório final.pdf" in h["texto"] for h in hist)

    # tarefa encerrada não recebe entrega
    client.patch(f"/api/v1/os/tarefas/{t['id']}", json={"status": "feito"}, headers=ceo["h"])
    r = client.post(
        url, files={"arquivo": ("tarde.pdf", b"%PDF tarde", "application/pdf")},
        data={"entregar": "true"}, headers=joao["h"],
    )  # fmt: skip
    assert r.status_code == 422
