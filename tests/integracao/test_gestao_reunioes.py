"""Serrano OS no PostGIS real: reuniões com ata e encaminhamentos; menções em comentários."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from tests.integracao.apoio import Conn
from tests.integracao.test_gestao_tarefas import _avisos, _pessoa

pytestmark = pytest.mark.integracao


def test_reuniao_ata_e_encaminhamentos(client: TestClient, admin: Conn) -> None:
    ceo = _pessoa(client, admin, "Marcos", ["admin"])
    joao = _pessoa(client, admin, "Joao", ["operacao"])
    fin = _pessoa(client, admin, "Fin", ["financeiro"])
    inicio = datetime.now(UTC) + timedelta(days=1)

    r = client.post(
        "/api/v1/os/reunioes",
        json={"titulo": "Reunião semanal", "inicio": inicio.isoformat(),
              "participantes": [joao["id"]], "pauta": "1. Clientes novos"},
        headers=ceo["h"],
    )  # fmt: skip
    assert r.status_code == 201, r.text
    reu = r.json()
    assert set(reu["participantes"]) == {ceo["id"], joao["id"]}
    assert sorted(reu["participantes_nomes"]) == ["Joao", "Marcos"]
    assert any(
        a.startswith("Marcos chamou você para “Reunião semanal”") for a in _avisos(client, joao)
    )

    # participante registra a ata; quem não participa (e só lê projetos) não edita
    r = client.patch(
        f"/api/v1/os/reunioes/{reu['id']}", json={"ata": "Decidimos revisar o funil."},
        headers=joao["h"],
    )  # fmt: skip
    assert r.status_code == 200 and r.json()["ata"] == "Decidimos revisar o funil."
    assert (
        client.patch(
            f"/api/v1/os/reunioes/{reu['id']}", json={"ata": "x"}, headers=fin["h"]
        ).status_code
        == 403
    )
    assert (
        client.get(f"/api/v1/os/reunioes/{reu['id']}", headers=fin["h"]).json()["pode_editar"]
        is False
    )

    prazo = (date.today() + timedelta(days=5)).isoformat()
    r = client.post(
        f"/api/v1/os/reunioes/{reu['id']}/encaminhamentos",
        json={"titulo": "Revisar o funil", "responsavel_id": joao["id"], "prazo": prazo},
        headers=ceo["h"],
    )  # fmt: skip
    assert r.status_code == 201, r.text
    assert r.json()["reuniao_id"] == reu["id"]
    detalhe = client.get(f"/api/v1/os/reunioes/{reu['id']}", headers=ceo["h"]).json()
    assert detalhe["encaminhamentos"] == 1
    assert [t["titulo"] for t in detalhe["tarefas"]] == ["Revisar o funil"]
    minhas = client.get("/api/v1/os/tarefas", params={"escopo": "minhas"}, headers=joao["h"]).json()
    assert any(t["titulo"] == "Revisar o funil" for t in minhas)

    # mudar o horário avisa os participantes
    novo = (inicio + timedelta(hours=2)).isoformat()
    client.patch(f"/api/v1/os/reunioes/{reu['id']}", json={"inicio": novo}, headers=ceo["h"])
    assert any("“Reunião semanal” mudou para" in a for a in _avisos(client, joao))

    agenda = client.get(
        "/api/v1/os/reunioes",
        params={"de": datetime.now(UTC).isoformat(), "minhas": True}, headers=joao["h"],
    ).json()  # fmt: skip
    assert [x["id"] for x in agenda] == [reu["id"]]


def test_mencao_em_comentario(client: TestClient, admin: Conn) -> None:
    ceo = _pessoa(client, admin, "Marcos", ["admin"])
    joao = _pessoa(client, admin, "Joao", ["operacao"])
    ana = _pessoa(client, admin, "Ana", ["comercial"])
    t = client.post(
        "/api/v1/os/tarefas", json={"titulo": "Proposta Fazenda X", "responsavel_id": joao["id"]},
        headers=ceo["h"],
    ).json()  # fmt: skip
    r = client.post(
        f"/api/v1/os/tarefas/{t['id']}/comentarios",
        json={"texto": "@Ana consegue revisar o preço?", "mencionados": [ana["id"]]},
        headers=joao["h"],
    )  # fmt: skip
    assert r.status_code == 201, r.text
    assert _avisos(client, ana) == [
        "Joao mencionou você em “Proposta Fazenda X”: @Ana consegue revisar o preço?"
    ]
    assert any(a.startswith("Joao comentou em") for a in _avisos(client, ceo))
