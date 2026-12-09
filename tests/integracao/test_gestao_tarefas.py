"""Serrano OS no PostGIS real: tarefas do time, avisos, checklist, recorrência e projetos."""

from __future__ import annotations

import uuid
from datetime import date, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integracao.apoio import Conn
from tests.integracao.test_gestao import _colaborador, _login

pytestmark = pytest.mark.integracao


def _pessoa(client: TestClient, admin: Conn, nome: str, papeis: list[str]) -> dict[str, Any]:
    email = f"{nome.lower()}-{uuid.uuid4().hex[:8]}@serrano.dev"
    _colaborador(admin, email, nome, papeis)
    h = _login(admin, email)
    eu = client.get("/api/v1/os/eu", headers=h).json()
    return {"h": h, "id": eu["id"]}


def _avisos(client: TestClient, p: dict[str, Any]) -> list[str]:
    return [
        n["texto"] for n in client.get("/api/v1/os/notificacoes", headers=p["h"]).json()["itens"]
    ]


def test_tarefa_para_o_joao(client: TestClient, admin: Conn) -> None:
    ceo = _pessoa(client, admin, "Marcos", ["admin"])
    joao = _pessoa(client, admin, "Joao", ["operacao"])
    fin = _pessoa(client, admin, "Fin", ["financeiro"])

    r = client.post(
        "/api/v1/os/tarefas",
        json={
            "titulo": "Verificar o cadastro da Fazenda X", "responsavel_id": joao["id"],
            "prioridade": "alta", "prazo": (date.today() + timedelta(days=2)).isoformat(),
            "itens": ["Conferir arquivos", "Subir no app"], "etiquetas": ["Suporte", "suporte"],
        },
        headers=ceo["h"],
    )  # fmt: skip
    assert r.status_code == 201, r.text
    t = r.json()
    assert t["responsavel_nome"] == "Joao" and t["criado_por_nome"] == "Marcos"
    assert [i["texto"] for i in t["itens"]] == ["Conferir arquivos", "Subir no app"]
    assert t["etiquetas"] == ["suporte"]
    assert _avisos(client, joao) == [
        "Marcos criou uma tarefa para você: Verificar o cadastro da Fazenda X"
    ]
    assert client.get("/api/v1/os/notificacoes", headers=joao["h"]).json()["nao_lidas"] == 1

    minhas = client.get("/api/v1/os/tarefas", params={"escopo": "minhas"}, headers=joao["h"]).json()
    assert [x["id"] for x in minhas] == [t["id"]]
    delegadas = client.get(
        "/api/v1/os/tarefas", params={"escopo": "delegadas"}, headers=ceo["h"]
    ).json()
    assert [x["id"] for x in delegadas] == [t["id"]]

    # João marca o checklist, comenta e conclui; o Marcos é avisado
    item = t["itens"][0]["id"]
    assert (
        client.patch(
            f"/api/v1/os/itens/{item}", json={"feito": True}, headers=joao["h"]
        ).status_code
        == 200
    )
    c = client.post(
        f"/api/v1/os/tarefas/{t['id']}/comentarios", json={"texto": "Faltava um arquivo."},
        headers=joao["h"],
    )  # fmt: skip
    assert c.status_code == 201
    feito = client.patch(
        f"/api/v1/os/tarefas/{t['id']}", json={"status": "feito"}, headers=joao["h"]
    )
    assert feito.status_code == 200 and feito.json()["concluida_em"]
    avisos_ceo = _avisos(client, ceo)
    assert "Joao concluiu: Verificar o cadastro da Fazenda X" in avisos_ceo
    assert any("comentou" in a for a in avisos_ceo)
    hist = client.get(f"/api/v1/os/historico/tarefa/{t['id']}", headers=ceo["h"]).json()
    assert hist[0]["texto"] == "Joao mudou de A fazer para Feito."

    # financeiro só lê projetos: vê, mas não mexe na tarefa dos outros
    assert (
        client.get(f"/api/v1/os/tarefas/{t['id']}", headers=fin["h"]).json()["pode_editar"] is False
    )
    r = client.patch(
        f"/api/v1/os/tarefas/{t['id']}", json={"prioridade": "baixa"}, headers=fin["h"]
    )
    assert r.status_code == 403
    # ...mas cria e conclui as próprias
    propria = client.post(
        "/api/v1/os/tarefas", json={"titulo": "Pagar a nuvem"}, headers=fin["h"]
    ).json()
    assert propria["responsavel_id"] == fin["id"]
    r = client.patch(
        f"/api/v1/os/tarefas/{propria['id']}", json={"status": "feito"}, headers=fin["h"]
    )
    assert r.status_code == 200

    client.post("/api/v1/os/notificacoes/lidas", json={}, headers=joao["h"])
    assert client.get("/api/v1/os/notificacoes", headers=joao["h"]).json()["nao_lidas"] == 0


def test_recorrente_gera_a_proxima(client: TestClient, admin: Conn) -> None:
    ceo = _pessoa(client, admin, "Marcos", ["admin"])
    prazo = date.today()
    t = client.post(
        "/api/v1/os/tarefas",
        json={"titulo": "Conferir backups", "recorrencia": "semanal", "prazo": prazo.isoformat(),
              "itens": ["Abrir a pasta", "Ver o tamanho"]},
        headers=ceo["h"],
    ).json()  # fmt: skip
    client.patch(f"/api/v1/os/itens/{t['itens'][0]['id']}", json={"feito": True}, headers=ceo["h"])
    client.patch(f"/api/v1/os/tarefas/{t['id']}", json={"status": "feito"}, headers=ceo["h"])
    abertas = client.get(
        "/api/v1/os/tarefas", params={"escopo": "minhas", "abertas": True, "busca": "backups"},
        headers=ceo["h"],
    ).json()  # fmt: skip
    assert len(abertas) == 1
    proxima = client.get(f"/api/v1/os/tarefas/{abertas[0]['id']}", headers=ceo["h"]).json()
    assert proxima["prazo"] == (prazo + timedelta(weeks=1)).isoformat()
    assert proxima["origem_id"] == t["id"] and proxima["recorrencia"] == "semanal"
    assert [i["feito"] for i in proxima["itens"]] == [False, False]


def test_projeto_e_aviso_de_prazo(client: TestClient, admin: Conn, container: Any) -> None:
    ceo = _pessoa(client, admin, "Marcos", ["admin"])
    joao = _pessoa(client, admin, "Joao", ["operacao"])
    p = client.post(
        "/api/v1/os/projetos", json={"nome": "Site novo", "cor": "ceu", "responsavel_id": joao["id"]},
        headers=ceo["h"],
    )  # fmt: skip
    assert p.status_code == 201, p.text
    projeto = p.json()
    ontem = (date.today() - timedelta(days=1)).isoformat()
    client.post(
        "/api/v1/os/tarefas",
        json={"titulo": "Trocar as fotos", "projeto_id": projeto["id"], "responsavel_id": joao["id"],
              "prazo": ontem},
        headers=ceo["h"],
    )  # fmt: skip
    detalhe = client.get(f"/api/v1/os/projetos/{projeto['id']}", headers=joao["h"]).json()
    assert detalhe["tarefas_total"] == 1 and detalhe["tarefas_atrasadas"] == 1
    assert [x["titulo"] for x in detalhe["tarefas"]] == ["Trocar as fotos"]

    assert container.tarefas.avisar_prazos() >= 1
    assert container.tarefas.avisar_prazos() == 0  # um aviso por tarefa por dia
    assert any(a.startswith("Tarefa atrasada desde") for a in _avisos(client, joao))

    resumo = client.get("/api/v1/os/tarefas-resumo", headers=joao["h"]).json()
    assert resumo["minhas_atrasadas"] >= 1
    assert any(x["nome"] == "Joao" and x["atrasadas"] >= 1 for x in resumo["por_pessoa"])
