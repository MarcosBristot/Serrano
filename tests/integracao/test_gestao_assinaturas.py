"""Serrano OS no PostGIS real: assinaturas, cobranças no financeiro, indicadores e avisos."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from sistemacampero.domain.gestao.tempo import hoje_local
from tests.integracao.apoio import Conn
from tests.integracao.test_gestao_tarefas import _avisos, _pessoa

pytestmark = pytest.mark.integracao
URL = "/api/v1/os/assinaturas"


def _conta(client: TestClient, h: dict[str, str], nome: str) -> str:
    r = client.post("/api/v1/os/contas", json={"nome": nome}, headers=h)
    assert r.status_code == 201, r.text
    return str(r.json()["id"])


def test_assinaturas(client: TestClient, admin: Conn, container: Any) -> None:
    fin = _pessoa(client, admin, "Fin", ["financeiro"])
    vendas = _pessoa(client, admin, "Vera", ["comercial"])
    joao = _pessoa(client, admin, "Joao", ["operacao"])
    hoje = hoje_local()
    conta = _conta(client, vendas["h"], "Fazenda Assinante")

    # comercial cadastra; operação só lê
    corpo = {"conta_id": conta, "plano": "Básico", "valor_centavos": 40000,
             "inicio": (hoje - timedelta(days=400)).isoformat(), "forma": "pix",
             "maquinas": 5, "responsavel_id": fin["id"]}  # fmt: skip
    assert client.post(URL, json=corpo, headers=joao["h"]).status_code == 403
    r = client.post(URL, json=corpo, headers=vendas["h"])
    assert r.status_code == 201, r.text
    ass = r.json()
    # começou há mais de um ano: a primeira cobrança é a próxima, sem cobrar o passado
    assert ass["status"] == "ativa"
    prox = date.fromisoformat(ass["proxima_cobranca"])
    assert hoje <= prox <= hoje + timedelta(days=31)
    assert client.get(URL, headers=joao["h"]).status_code == 200

    # anual com início hoje: cobrança entra no financeiro já, uma vez só
    r = client.post(
        URL,
        json={"conta_id": conta, "plano": "Anual", "valor_centavos": 360000, "ciclo": "anual",
              "inicio": hoje.isoformat()},
        headers=fin["h"],
    )  # fmt: skip
    anual = r.json()
    assert container.assinaturas.gerar_cobrancas() >= 1
    assert container.assinaturas.gerar_cobrancas() == 0
    det = client.get(f"{URL}/{anual['id']}", headers=fin["h"]).json()
    assert [c["vencimento"] for c in det["cobrancas"]] == [hoje.isoformat()]
    assert det["proxima_cobranca"] == hoje.replace(year=hoje.year + 1).isoformat()
    lanc = client.get(
        "/api/v1/os/financeiro/lancamentos", params={"conta_id": conta}, headers=fin["h"]
    ).json()
    receita = next(x for x in lanc if x["valor_centavos"] == 360000)
    assert receita["tipo"] == "receita" and receita["categoria_nome"] == "Assinaturas"
    # quem não vê o financeiro não vê as cobranças
    assert client.get(f"{URL}/{anual['id']}", headers=vendas["h"]).json()["cobrancas"] == []

    # receita recorrente: 400 mensal + 3600/12 anual
    res = client.get(f"{URL}/resumo", headers=fin["h"]).json()
    assert res["mrr"] >= 40000 + 30000 and res["ativas"] >= 2
    assert res["historico"][-1]["mrr"] >= 70000 and len(res["historico"]) == 12

    # cobrança atrasada: aparece no filtro e avisa o responsável
    admin.execute(
        "update gestao.lancamentos set vencimento = %s where id = %s",
        (hoje - timedelta(days=10), receita["id"]),
    )
    atrasadas = client.get(URL, params={"status": "em_atraso"}, headers=fin["h"]).json()
    assert [a["id"] for a in atrasadas if a["conta_id"] == conta] == [anual["id"]]
    assert container.assinaturas.avisar() >= 1
    assert container.assinaturas.avisar() == 0
    assert any("cobrança atrasada" in t for t in _avisos(client, fin))

    # cancelar: para de cobrar, guarda motivo e data; aparece na ficha do cliente
    r = client.patch(
        f"{URL}/{ass['id']}", json={"status": "cancelada", "motivo_cancelamento": "Vendeu a fazenda"},
        headers=vendas["h"],
    )  # fmt: skip
    cancelada = r.json()
    assert cancelada["cancelada_em"] == hoje.isoformat() and cancelada["proxima_cobranca"] is None
    hist = client.get(f"/api/v1/os/historico/conta/{conta}", headers=vendas["h"]).json()
    assert any("Vendeu a fazenda" in h["texto"] for h in hist)
    # reativar volta a cobrar
    r = client.patch(f"{URL}/{ass['id']}", json={"status": "ativa"}, headers=vendas["h"])
    assert r.json()["proxima_cobranca"] is not None and r.json()["cancelada_em"] is None

    # datas incoerentes e cliente inexistente
    r = client.patch(f"{URL}/{ass['id']}", json={"fim": "2000-01-01"}, headers=vendas["h"])
    assert r.status_code == 422
    corpo["conta_id"] = "00000000-0000-0000-0000-000000000000"
    assert client.post(URL, json=corpo, headers=vendas["h"]).status_code == 404


def test_teste_e_renovacao_avisam(client: TestClient, admin: Conn, container: Any) -> None:
    fin = _pessoa(client, admin, "Fin", ["financeiro"])
    vendas = _pessoa(client, admin, "Vera", ["comercial"])
    hoje = hoje_local()
    conta = _conta(client, vendas["h"], "Fazenda Teste")
    r = client.post(
        URL,
        json={"conta_id": conta, "plano": "Básico", "valor_centavos": 40000, "status": "teste",
              "inicio": hoje.isoformat(), "fim": (hoje + timedelta(days=2)).isoformat()},
        headers=fin["h"],
    )  # fmt: skip
    teste = r.json()
    assert teste["proxima_cobranca"] is None
    assert container.assinaturas.avisar() >= 1
    assert any("acaba em" in t for t in _avisos(client, fin))
    # virou cliente: ativar começa a cobrar
    r = client.patch(
        f"{URL}/{teste['id']}", json={"status": "ativa", "fim": None}, headers=fin["h"]
    )
    assert r.json()["proxima_cobranca"] == hoje.isoformat()
