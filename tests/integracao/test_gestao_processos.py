"""Serrano OS no PostGIS real: modelos de processo e feed de atividades do time."""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from tests.integracao.apoio import Conn
from tests.integracao.test_gestao_tarefas import _avisos, _pessoa

pytestmark = pytest.mark.integracao


def test_processo_vira_projeto_com_tarefas(client: TestClient, admin: Conn) -> None:
    ceo = _pessoa(client, admin, "Marcos", ["admin"])
    joao = _pessoa(client, admin, "Joao", ["operacao"])
    carla = _pessoa(client, admin, "Fin", ["financeiro"])  # projetos: só ler

    modelo = {
        "nome": "Implantação de cliente", "cor": "ceu",
        "etapas": [
            {"titulo": "Reunião de início", "dias_prazo": 0, "prioridade": "alta"},
            {"titulo": "Configurar a conta", "responsavel_id": joao["id"], "dias_prazo": 3,
             "itens": ["Criar usuários", "Cadastrar máquinas"]},
            {"titulo": "Treinamento", "dias_prazo": 10},
        ],
    }  # fmt: skip
    assert client.post("/api/v1/os/processos", json=modelo, headers=carla["h"]).status_code == 403
    r = client.post("/api/v1/os/processos", json=modelo, headers=ceo["h"])
    assert r.status_code == 201, r.text
    m = r.json()
    assert [e["titulo"] for e in m["etapas"]] == [
        "Reunião de início", "Configurar a conta", "Treinamento",
    ]  # fmt: skip
    assert m["etapas"][1]["responsavel_nome"] == "Joao"

    inicio = date.today()
    r = client.post(
        f"/api/v1/os/processos/{m['id']}/iniciar",
        json={"nome": "Implantação Fazenda Boa Vista", "inicio": inicio.isoformat()},
        headers=ceo["h"],
    )
    assert r.status_code == 201, r.text
    p = r.json()
    assert p["nome"] == "Implantação Fazenda Boa Vista" and p["tarefas_total"] == 3
    assert p["prazo"] == (inicio + timedelta(days=10)).isoformat()
    por_titulo = {t["titulo"]: t for t in p["tarefas"]}
    config = por_titulo["Configurar a conta"]
    assert config["responsavel_nome"] == "Joao" and config["itens_total"] == 2
    assert config["prazo"] == (inicio + timedelta(days=3)).isoformat()
    assert por_titulo["Treinamento"]["responsavel_id"] == ceo["id"]  # sem dono: o do projeto
    assert "Marcos criou uma tarefa para você: Configurar a conta" in _avisos(client, joao)

    lista = client.get("/api/v1/os/processos", headers=carla["h"]).json()
    assert any(x["id"] == m["id"] and x["usos"] == 1 and x["etapas"] == 3 for x in lista)

    # editar substitui as etapas; desativado não inicia
    modelo["etapas"] = modelo["etapas"][:1]
    modelo["ativo"] = False
    r = client.put(f"/api/v1/os/processos/{m['id']}", json=modelo, headers=ceo["h"])
    assert r.status_code == 200 and len(r.json()["etapas"]) == 1
    r = client.post(f"/api/v1/os/processos/{m['id']}/iniciar", json={}, headers=ceo["h"])
    assert r.status_code == 422


def test_atividades_do_time(client: TestClient, admin: Conn) -> None:
    ceo = _pessoa(client, admin, "Marcos", ["admin"])
    joao = _pessoa(client, admin, "Joao", ["operacao"])
    fin = _pessoa(client, admin, "Fin", ["financeiro"])
    t = client.post(
        "/api/v1/os/tarefas", json={"titulo": "Revisar contrato", "responsavel_id": joao["id"]},
        headers=ceo["h"],
    ).json()  # fmt: skip
    client.patch(f"/api/v1/os/tarefas/{t['id']}", json={"status": "fazendo"}, headers=joao["h"])

    feed = client.get(
        "/api/v1/os/atividades", params={"autor_id": joao["id"]}, headers=ceo["h"]
    ).json()
    assert feed[0]["texto"] == "Joao mudou de A fazer para Fazendo."
    assert feed[0]["alvo_nome"] == "Revisar contrato" and feed[0]["entidade"] == "tarefa"
    # o financeiro não vê configurações (cadastro da equipe), mas vê as tarefas
    sem_conf = client.get(
        "/api/v1/os/atividades", params={"entidade": "colaborador"}, headers=fin["h"]
    )
    assert sem_conf.json() == []
    todas = client.get("/api/v1/os/atividades", headers=fin["h"]).json()
    assert any(a["alvo_nome"] == "Revisar contrato" for a in todas)
