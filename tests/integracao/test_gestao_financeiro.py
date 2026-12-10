"""Serrano OS no PostGIS real: lançamentos, recorrência, resumo, permissões e avisos."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integracao.apoio import Conn
from tests.integracao.test_gestao_tarefas import _avisos, _pessoa

pytestmark = pytest.mark.integracao


def test_financeiro(client: TestClient, admin: Conn, container: Any) -> None:
    fin = _pessoa(client, admin, "Fin", ["financeiro"])
    joao = _pessoa(client, admin, "Joao", ["operacao"])
    hoje = date.today()
    cats = client.get("/api/v1/os/financeiro/categorias", headers=fin["h"]).json()
    nuvem = next(c for c in cats if c["nome"] == "Nuvem e infraestrutura")
    assinaturas = next(c for c in cats if c["nome"] == "Assinaturas")

    # operação não vê o financeiro
    assert client.get("/api/v1/os/financeiro/categorias", headers=joao["h"]).status_code == 403

    r = client.post(
        "/api/v1/os/financeiro/lancamentos",
        json={"tipo": "despesa", "descricao": "Servidor", "valor_centavos": 15000,
              "vencimento": hoje.isoformat(), "categoria_id": nuvem["id"],
              "recorrencia": "mensal", "forma": "cartao"},
        headers=fin["h"],
    )  # fmt: skip
    assert r.status_code == 201, r.text
    servidor = r.json()
    assert (
        servidor["status"] == "pendente" and servidor["categoria_nome"] == "Nuvem e infraestrutura"
    )

    # categoria do tipo errado é recusada
    r = client.post(
        "/api/v1/os/financeiro/lancamentos",
        json={"tipo": "receita", "descricao": "Plano", "valor_centavos": 9900,
              "vencimento": hoje.isoformat(), "categoria_id": nuvem["id"]},
        headers=fin["h"],
    )  # fmt: skip
    assert r.status_code == 422
    client.post(
        "/api/v1/os/financeiro/lancamentos",
        json={"tipo": "receita", "descricao": "Plano Fazenda", "valor_centavos": 49900,
              "vencimento": hoje.isoformat(), "categoria_id": assinaturas["id"],
              "pago_em": hoje.isoformat()},
        headers=fin["h"],
    )  # fmt: skip
    client.post(
        "/api/v1/os/financeiro/lancamentos",
        json={"tipo": "receita", "descricao": "Implantação atrasada", "valor_centavos": 100000,
              "vencimento": (hoje - timedelta(days=40)).isoformat()},
        headers=fin["h"],
    )  # fmt: skip

    # avisos: uma vez por dia
    assert container.financeiro.avisar_vencimentos() >= 1
    assert container.financeiro.avisar_vencimentos() == 0
    assert any("vencendo hoje ou atrasados" in a for a in _avisos(client, fin))

    # pagar o recorrente cria o próximo, uma vez só
    r = client.patch(
        f"/api/v1/os/financeiro/lancamentos/{servidor['id']}", json={"status": "pago"},
        headers=fin["h"],
    )  # fmt: skip
    assert r.status_code == 200 and r.json()["pago_em"] == hoje.isoformat()
    client.patch(
        f"/api/v1/os/financeiro/lancamentos/{servidor['id']}", json={"status": "pendente"},
        headers=fin["h"],
    )  # fmt: skip
    client.patch(
        f"/api/v1/os/financeiro/lancamentos/{servidor['id']}", json={"status": "pago"},
        headers=fin["h"],
    )  # fmt: skip
    seguintes = client.get(
        "/api/v1/os/financeiro/lancamentos", params={"busca": "Servidor"}, headers=fin["h"]
    ).json()
    assert len(seguintes) == 2
    proximo = next(x for x in seguintes if x["id"] != servidor["id"])
    assert proximo["status"] == "pendente" and proximo["origem_id"] == servidor["id"]
    assert proximo["vencimento"] > hoje.isoformat()

    resumo = client.get(
        "/api/v1/os/financeiro/resumo", params={"ano": hoje.year, "mes": hoje.month},
        headers=fin["h"],
    ).json()  # fmt: skip
    assert resumo["recebido"] >= 49900 and resumo["pago"] >= 15000
    assert resumo["atrasados"]["receber"] >= 100000
    atrasados = client.get(
        "/api/v1/os/financeiro/lancamentos", params={"atrasados": True}, headers=fin["h"]
    ).json()
    assert any(x["descricao"] == "Implantação atrasada" for x in atrasados)
