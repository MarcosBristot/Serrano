"""Serrano OS no PostGIS real: acesso do colaborador, equipe, linha do tempo e auditoria."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.conftest import emitir_token
from tests.integracao.apoio import Conn, criar_usuario

pytestmark = pytest.mark.integracao


def _login(admin: Conn, email: str) -> dict[str, str]:
    uid = criar_usuario(admin)
    admin.execute("update auth.users set email = %s where id = %s", (email, uid))
    return {"Authorization": f"Bearer {emitir_token(uid, email=email)}"}


def _colaborador(admin: Conn, email: str, nome: str, papeis: list[str]) -> None:
    admin.execute(
        "insert into gestao.colaboradores (email, nome, papeis) values (%s, %s, %s)",
        (email, nome, papeis),
    )


@pytest.fixture
def ceo(admin: Conn) -> dict[str, str]:
    email = f"ceo-{uuid.uuid4().hex[:8]}@serrano.dev"
    _colaborador(admin, email, "CEO", ["admin"])
    return _login(admin, email)


def test_quem_nao_e_da_equipe_nao_entra(client: TestClient, org: dict[str, Any]) -> None:
    """Cliente do produto (owner da própria fazenda) não acessa o OS."""
    r = client.get("/api/v1/os/eu", headers=org["auth"])
    assert r.status_code == 403 and r.json()["code"] == "OS_NAO_COLABORADOR"


def test_primeiro_acesso_vincula_pelo_email(
    client: TestClient, admin: Conn, ceo: dict[str, str]
) -> None:
    eu = client.get("/api/v1/os/eu", headers=ceo)
    assert eu.status_code == 200, eu.text
    assert eu.json()["papeis"] == ["admin"]
    assert set(eu.json()["permissoes"].values()) == {"editar"}
    col = admin.execute(
        "select usuario_id, ultimo_acesso_em from gestao.colaboradores where id = %s",
        (eu.json()["id"],),
    ).fetchone()
    assert col and col["usuario_id"] and col["ultimo_acesso_em"]
    hist = client.get(f"/api/v1/os/historico/colaborador/{eu.json()['id']}", headers=ceo).json()
    assert [h["texto"] for h in hist] == ["Primeiro acesso ao Bolicho Serrano."]


def test_equipe_permissoes_e_auditoria(
    client: TestClient, admin: Conn, ceo: dict[str, str]
) -> None:
    sufixo = uuid.uuid4().hex[:8]
    coo_email = f"coo-{sufixo}@serrano.dev"
    r = client.post(
        "/api/v1/os/colaboradores",
        json={"email": coo_email.upper(), "nome": "COO", "papeis": ["operacao", "financeiro"]},
        headers=ceo,
    )
    assert r.status_code == 201, r.text
    coo = r.json()
    assert coo["email"] == coo_email and coo["vinculado"] is False
    assert coo["permissoes"]["financeiro"] == "editar"
    assert coo["permissoes"]["configuracoes"] == "nenhum"
    repetido = client.post(
        "/api/v1/os/colaboradores",
        json={"email": coo_email, "nome": "COO 2", "papeis": ["operacao"]},
        headers=ceo,
    )
    assert repetido.status_code == 409 and repetido.json()["code"] == "OS_EMAIL_EM_USO"

    h_coo = _login(admin, coo_email)
    assert client.get("/api/v1/os/eu", headers=h_coo).json()["nome"] == "COO"
    # COO não administra a equipe nem a auditoria
    assert client.get("/api/v1/os/colaboradores", headers=h_coo).status_code == 403
    assert client.get("/api/v1/os/auditoria", headers=h_coo).status_code == 403
    proibido = client.post(
        "/api/v1/os/colaboradores",
        json={"email": "x@serrano.dev", "nome": "X", "papeis": ["admin"]},
        headers=h_coo,
    )
    assert proibido.status_code == 403 and proibido.json()["code"] == "OS_SEM_PERMISSAO"

    # ajuste individual: COO passa a só ler o financeiro
    p = client.patch(
        f"/api/v1/os/colaboradores/{coo['id']}",
        json={"permissoes": {"financeiro": "ler"}},
        headers=ceo,
    )
    assert p.status_code == 200 and p.json()["permissoes"]["financeiro"] == "ler"
    assert client.get("/api/v1/os/eu", headers=h_coo).json()["permissoes"]["financeiro"] == "ler"

    # desativado: perde o acesso na hora
    client.patch(f"/api/v1/os/colaboradores/{coo['id']}", json={"ativo": False}, headers=ceo)
    assert client.get("/api/v1/os/eu", headers=h_coo).json()["code"] == "OS_INATIVO"

    hist = client.get(f"/api/v1/os/historico/colaborador/{coo['id']}", headers=ceo).json()
    assert len(hist) == 4  # cadastro, 1º acesso, ajuste, desativação
    assert hist[0]["dados"]["depois"] == {"ativo": False} and hist[0]["autor_nome"] == "CEO"

    acoes = [a["acao"] for a in client.get("/api/v1/os/auditoria", headers=ceo).json()]
    assert "POST /api/v1/os/colaboradores" in acoes
    assert "PATCH /api/v1/os/colaboradores/{colaborador_id}" in acoes


def test_ultimo_admin_e_auto_desativacao(client: TestClient, admin: Conn) -> None:
    admin.execute("update gestao.colaboradores set ativo = false where 'admin' = any(papeis)")
    email = f"unico-{uuid.uuid4().hex[:8]}@serrano.dev"
    _colaborador(admin, email, "Único admin", ["admin"])
    h = _login(admin, email)
    eu = client.get("/api/v1/os/eu", headers=h).json()
    r = client.patch(
        f"/api/v1/os/colaboradores/{eu['id']}", json={"papeis": ["comercial"]}, headers=h
    )
    assert r.status_code == 409 and r.json()["code"] == "OS_ULTIMO_ADMIN"
    r = client.patch(f"/api/v1/os/colaboradores/{eu['id']}", json={"ativo": False}, headers=h)
    assert r.status_code == 409 and r.json()["code"] == "OS_AUTO_DESATIVAR"


def test_registro_na_linha_do_tempo_respeita_o_modulo(
    client: TestClient, admin: Conn, ceo: dict[str, str]
) -> None:
    email = f"vendas-{uuid.uuid4().hex[:8]}@serrano.dev"
    _colaborador(admin, email, "Vendas", ["comercial"])
    h = _login(admin, email)
    alvo = str(uuid.uuid4())
    ok = client.post(
        f"/api/v1/os/historico/oportunidade/{alvo}",
        json={"tipo": "ligacao", "texto": "Ligou pedindo a proposta."},
        headers=h,
    )
    assert ok.status_code == 201, ok.text
    lista = client.get(f"/api/v1/os/historico/oportunidade/{alvo}", headers=h).json()
    assert lista[0]["autor_nome"] == "Vendas" and lista[0]["tipo"] == "ligacao"
    # comercial não registra no financeiro
    r = client.post(f"/api/v1/os/historico/lancamento/{alvo}", json={"texto": "x"}, headers=h)
    assert r.status_code == 403
    assert client.get(f"/api/v1/os/historico/planeta/{alvo}", headers=h).status_code == 422
