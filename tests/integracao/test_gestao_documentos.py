"""Serrano OS no PostGIS real: arquivos com versões, páginas, restritos, permissões e validade."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integracao.apoio import Conn
from tests.integracao.test_gestao_tarefas import _avisos, _pessoa

pytestmark = pytest.mark.integracao
U = "/api/v1/os/documentos"


def test_documentos(client: TestClient, admin: Conn, container: Any) -> None:
    ana = _pessoa(client, admin, "Ana", ["admin"])
    joao = _pessoa(client, admin, "Joao", ["operacao"])
    bia = _pessoa(client, admin, "Bia", ["comercial"])

    # arquivo com validade próxima
    vence = (date.today() + timedelta(days=10)).isoformat()
    r = client.post(
        f"{U}/arquivos",
        files={"arquivo": ("Contrato Fazenda Exemplo.pdf", b"%PDF-1.4 v1", "application/pdf")},
        data={"pasta": "contratos", "validade": vence},
        headers=joao["h"],
    )
    assert r.status_code == 201, r.text
    doc = r.json()
    assert doc["titulo"] == "Contrato Fazenda Exemplo" and doc["versao_atual"] == 1
    assert doc["nome_arquivo"] == "Contrato Fazenda Exemplo.pdf" and doc["tamanho"] == 11

    # nova versão por outra pessoa avisa quem criou
    r = client.post(
        f"{U}/{doc['id']}/versoes",
        files={"arquivo": ("contrato-v2.pdf", b"%PDF-1.4 v2 assinado", "application/pdf")},
        data={"nota": "Versão assinada"},
        headers=bia["h"],
    )
    assert r.status_code == 201, r.text
    assert r.json()["versao_atual"] == 2 and len(r.json()["versoes"]) == 2
    assert any("enviou a versão 2" in a for a in _avisos(client, joao))

    baixado = client.get(f"{U}/{doc['id']}/arquivo", headers=ana["h"])
    assert baixado.content == b"%PDF-1.4 v2 assinado"
    assert "contrato-v2.pdf" in baixado.headers["content-disposition"]
    v1 = client.get(f"{U}/{doc['id']}/arquivo", params={"versao": 1}, headers=ana["h"])
    assert v1.content == b"%PDF-1.4 v1"

    # página restrita: só quem criou e administradores veem
    r = client.post(
        f"{U}/paginas",
        json={"titulo": "Salários", "pasta": "pessoas", "conteudo": "Tabela", "restrito": True},
        headers=bia["h"],
    )
    assert r.status_code == 201, r.text
    pagina = r.json()
    assert client.get(f"{U}/{pagina['id']}", headers=joao["h"]).status_code == 404
    assert client.get(f"{U}/{pagina['id']}", headers=ana["h"]).status_code == 200
    titulos = [d["titulo"] for d in client.get(U, headers=joao["h"]).json()["itens"]]
    assert "Salários" not in titulos and "Contrato Fazenda Exemplo" in titulos
    hist = f"/api/v1/os/historico/documento/{pagina['id']}"
    assert client.get(hist, headers=joao["h"]).status_code == 404
    assert client.get(hist, headers=bia["h"]).status_code == 200
    feed = client.get("/api/v1/os/atividades", headers=joao["h"]).json()
    assert all(a["entidade_id"] != pagina["id"] for a in feed)
    r = client.patch(f"{U}/{pagina['id']}", json={"conteudo": "Tabela nova"}, headers=bia["h"])
    assert r.json()["conteudo"] == "Tabela nova"

    # busca pelo nome do arquivo e filtro de vencendo
    achados = client.get(U, params={"busca": "contrato-v2"}, headers=bia["h"]).json()["itens"]
    assert [d["id"] for d in achados] == [doc["id"]]
    vencendo = client.get(U, params={"vencendo": True}, headers=bia["h"]).json()["itens"]
    assert any(d["id"] == doc["id"] for d in vencendo)

    # aviso de validade, uma vez por fase
    assert container.documentos.avisar_validades() >= 1
    assert container.documentos.avisar_validades() == 0
    assert any("Contrato Fazenda Exemplo" in a and "vence" in a for a in _avisos(client, joao))

    # só quem criou ou administrador exclui; o arquivo some do storage
    assert client.delete(f"{U}/{doc['id']}", headers=bia["h"]).status_code == 403
    assert client.delete(f"{U}/{doc['id']}", headers=joao["h"]).status_code == 204
    assert client.get(f"{U}/{doc['id']}", headers=joao["h"]).status_code == 404


def test_hoje_no_fuso_do_time(admin: Conn) -> None:
    """O banco e o Python concordam sobre "hoje" em Brasília (o servidor roda em UTC)."""
    from sistemacampero.domain.gestao.tempo import hoje_local

    linha = admin.execute("select gestao.hoje() as d").fetchone()
    assert linha is not None and linha["d"] == hoje_local()
