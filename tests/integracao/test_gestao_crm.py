"""Serrano OS no PostGIS real: contas, contatos, funil, automações de entrada e vínculo com o app."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integracao.apoio import Conn
from tests.integracao.test_gestao import _colaborador, _login

pytestmark = pytest.mark.integracao


@pytest.fixture
def vendas(admin: Conn) -> dict[str, str]:
    email = f"vendas-{uuid.uuid4().hex[:8]}@serrano.dev"
    _colaborador(admin, email, "Carla Vendas", ["comercial"])
    return _login(admin, email)


@pytest.fixture
def financeiro(admin: Conn) -> dict[str, str]:
    email = f"fin-{uuid.uuid4().hex[:8]}@serrano.dev"
    _colaborador(admin, email, "Fin", ["financeiro"])
    return _login(admin, email)


def test_conta_contatos_e_ficha(
    client: TestClient, vendas: dict[str, str], financeiro: dict[str, str]
) -> None:
    r = client.post(
        "/api/v1/os/contas",
        json={
            "nome": "Fazenda Boa Vista", "documento": "12.345.678/0001-90", "uf": "rs",
            "cidade": "Passo Fundo", "maquinas": 6, "marcas": ["John Deere", " Case ", ""],
        },
        headers=vendas,
    )  # fmt: skip
    assert r.status_code == 201, r.text
    conta = r.json()
    assert conta["documento"] == "12345678000190" and conta["uf"] == "RS"
    assert conta["marcas"] == ["Case", "John Deere"] and conta["estagio"] == "lead"
    assert conta["responsavel_nome"] == "Carla Vendas"

    invalido = client.post(
        "/api/v1/os/contas", json={"nome": "X Y", "documento": "123"}, headers=vendas
    )
    assert invalido.status_code == 422 and invalido.json()["code"] == "OS_DOCUMENTO"

    p = client.post(
        f"/api/v1/os/contas/{conta['id']}/pessoas",
        json={"nome": "Seu João", "cargo": "Proprietário", "principal": True},
        headers=vendas,
    )
    assert p.status_code == 201, p.text
    p2 = client.post(
        f"/api/v1/os/contas/{conta['id']}/pessoas",
        json={"nome": "Maria", "cargo": "Gerente", "principal": True},
        headers=vendas,
    ).json()
    ficha = client.get(f"/api/v1/os/contas/{conta['id']}", headers=vendas).json()
    assert [(x["nome"], x["principal"]) for x in ficha["pessoas"]] == [
        ("Maria", True), ("Seu João", False)
    ]  # fmt: skip
    assert client.delete(f"/api/v1/os/pessoas/{p2['id']}", headers=vendas).status_code == 204

    alterada = client.patch(
        f"/api/v1/os/contas/{conta['id']}", json={"cidade": "Carazinho"}, headers=vendas
    )
    assert alterada.json()["cidade"] == "Carazinho"
    hist = client.get(f"/api/v1/os/historico/conta/{conta['id']}", headers=vendas).json()
    textos = [h["texto"] for h in hist]
    assert textos[0] == "Carla Vendas alterou cidade."
    assert "Carla Vendas removeu o contato Maria." in textos

    # financeiro só lê clientes e não edita
    assert client.get("/api/v1/os/contas", headers=financeiro).status_code == 200
    r = client.patch(f"/api/v1/os/contas/{conta['id']}", json={"nome": "Z Z"}, headers=financeiro)
    assert r.status_code == 403
    lista = client.get("/api/v1/os/contas", params={"busca": "carazinho"}, headers=vendas).json()
    assert [c["id"] for c in lista] == [conta["id"]]


def test_funil_move_a_conta_ate_cliente(client: TestClient, vendas: dict[str, str]) -> None:
    r = client.post(
        "/api/v1/os/oportunidades",
        json={
            "titulo": "Frota de 8 máquinas", "nova_conta": {"nome": "Agro Serra", "uf": "SC"},
            "origem": "indicacao", "plano_codigo": "fazenda", "valor_mensal_centavos": 40000,
        },
        headers=vendas,
    )  # fmt: skip
    assert r.status_code == 201, r.text
    op = r.json()
    assert op["etapa"] == "novo" and op["conta_nome"] == "Agro Serra"
    conta_url = f"/api/v1/os/contas/{op['conta_id']}"
    assert client.get(conta_url, headers=vendas).json()["origem"] == "indicacao"

    url = f"/api/v1/os/oportunidades/{op['id']}"
    client.patch(url, json={"etapa": "demonstracao"}, headers=vendas)
    assert client.get(conta_url, headers=vendas).json()["estagio"] == "negociacao"

    perdida = client.patch(url, json={"etapa": "perdida"}, headers=vendas)
    assert perdida.status_code == 422 and perdida.json()["code"] == "OS_MOTIVO_PERDA"

    ganha = client.patch(url, json={"etapa": "ganha"}, headers=vendas).json()
    assert ganha["etapa"] == "ganha" and ganha["fechada_em"]
    ficha = client.get(conta_url, headers=vendas).json()
    assert ficha["estagio"] == "cliente"
    assert [o["id"] for o in ficha["oportunidades"]] == [op["id"]]

    funil = client.get("/api/v1/os/funil", headers=vendas).json()
    assert any(o["id"] == op["id"] for o in funil["oportunidades"])
    hist = client.get(f"/api/v1/os/historico/oportunidade/{op['id']}", headers=vendas).json()
    assert hist[0]["texto"] == "Carla Vendas moveu de Demonstração para Ganha."
    conta_hist = client.get(f"/api/v1/os/historico/conta/{op['conta_id']}", headers=vendas).json()
    assert conta_hist[0]["texto"] == "A conta passou a cliente."

    reaberta = client.patch(url, json={"etapa": "negociacao"}, headers=vendas).json()
    assert reaberta["fechada_em"] is None
    assert client.get(conta_url, headers=vendas).json()["estagio"] == "cliente"  # não regride


def test_leads_do_site_e_pedidos_do_app_entram_sozinhos(
    client: TestClient, admin: Conn, vendas: dict[str, str], org: dict[str, Any]
) -> None:
    email = f"lead-{uuid.uuid4().hex[:8]}@exemplo.dev"
    admin.execute(
        "insert into interno.contatos (nome, email, telefone, fazenda, maquinas, mensagem)"
        " values ('Pedro', %s, '54 99999-0000', 'Fazenda Pinhal', 4, 'Quero uma demonstração')",
        (email,),
    )
    admin.execute(
        "insert into public.pedidos_assinatura (organizacao_id, plano_codigo, ciclo, telefone)"
        " values (%s, 'fazenda', 'anual', '54 98888-0000')",
        (org["id"],),
    )
    r = client.post("/api/v1/os/comercial/importar", headers=vendas)
    assert r.status_code == 200 and r.json()["importados"] >= 2
    assert client.post("/api/v1/os/comercial/importar", headers=vendas).json()["importados"] == 0

    contas = client.get("/api/v1/os/contas", params={"busca": email}, headers=vendas).json()
    assert [c["nome"] for c in contas] == ["Fazenda Pinhal"]
    ficha = client.get(f"/api/v1/os/contas/{contas[0]['id']}", headers=vendas).json()
    assert ficha["origem"] == "site" and ficha["pessoas"][0]["nome"] == "Pedro"
    assert ficha["oportunidades"][0]["titulo"] == "Contato pelo site"
    hist = client.get(f"/api/v1/os/historico/conta/{ficha['id']}", headers=vendas).json()
    assert any("Quero uma demonstração" in h["texto"] for h in hist)
    # o lead chega com dono, tarefa de responder em 24 h e aviso para quem atende
    assert ficha["responsavel_id"] is not None
    assert ficha["oportunidades"][0]["responsavel_id"] == ficha["responsavel_id"]
    assert hist[0]["texto"].startswith("Lead encaminhado para ")
    tarefa = admin.execute(
        "select responsavel_id, prioridade, etiquetas, prazo - gestao.hoje() as dias"
        " from gestao.tarefas where conta_id = %s",
        (ficha["id"],),
    ).fetchone()
    assert tarefa is not None and str(tarefa["responsavel_id"]) == ficha["responsavel_id"]
    assert (
        tarefa["prioridade"] == "alta" and tarefa["etiquetas"] == ["lead"] and tarefa["dias"] == 1
    )
    aviso = admin.execute(
        "select texto from gestao.notificacoes where colaborador_id = %s and tipo = 'lead_novo'"
        " order by id desc limit 1",
        (ficha["responsavel_id"],),
    ).fetchone()
    assert (
        aviso is not None and "Fazenda Pinhal" not in aviso["texto"] and "Pedro" in aviso["texto"]
    )

    orgs = client.get("/api/v1/os/produto/organizacoes", headers=vendas).json()
    minha = next(o for o in orgs if o["organizacao_id"] == str(org["id"]))
    assert minha["conta_id"] and minha["plano_codigo"] == "basico"
    app = client.get(f"/api/v1/os/contas/{minha['conta_id']}", headers=vendas).json()
    assert app["estagio"] == "negociacao" and app["produto"]["organizacao_id"] == str(org["id"])
    op = app["oportunidades"][0]
    assert op["etapa"] == "qualificado" and op["ciclo"] == "anual"
    assert op["valor_mensal_centavos"] == 400000 // 12 + (1 if 400000 % 12 >= 6 else 0)

    # o vínculo é único: outra conta não pega a mesma organização
    outra = client.post(
        "/api/v1/os/contas", json={"nome": "Duplicada", "organizacao_id": str(org["id"])},
        headers=vendas,
    )  # fmt: skip
    assert outra.status_code == 409 and outra.json()["code"] == "OS_ORGANIZACAO_VINCULADA"
