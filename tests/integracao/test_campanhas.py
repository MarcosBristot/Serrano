"""Site + OS no PostGIS real: visitas sem cookies, origem dos contatos e painel de campanhas."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integracao.apoio import Conn, um
from tests.integracao.test_gestao_tarefas import _pessoa
from tests.unit.test_gestao_campanhas import CHROME, IG

pytestmark = pytest.mark.integracao


def test_campanha_do_story_ate_o_funil(client: TestClient, admin: Conn, container: Any) -> None:
    story = {"pagina": "/?utm_source=ig&utm_campaign=story-dez", "fonte": "ig",
             "campanha": "Story-Dez", "meio": "story"}  # fmt: skip
    # mesma pessoa, duas páginas: 2 visitas, 1 visitante
    for pagina in ("/", "/privacidade"):
        r = client.post("/api/v1/site/visitas", json={**story, "pagina": pagina},
                        headers={"user-agent": IG})  # fmt: skip
        assert r.status_code == 204
    # robô da pré-visualização do link não conta; visita direta conta como "direto"
    client.post(
        "/api/v1/site/visitas", json=story, headers={"user-agent": "facebookexternalhit/1.1"}
    )
    client.post("/api/v1/site/visitas", json={"pagina": "/"}, headers={"user-agent": CHROME})
    linhas = admin.execute(
        "select fonte, campanha, pagina, celular, visitante from interno.visitas_site order by id"
    ).fetchall()
    assert [(v["fonte"], v["campanha"], v["pagina"], v["celular"]) for v in linhas][-3:] == [
        ("instagram", "story-dez", "/", True),
        ("instagram", "story-dez", "/privacidade", True),
        (None, None, "/", False),
    ]
    # nada pessoal guardado: só o hash do dia (sem IP, sem navegador)
    assert len(linhas[-1]["visitante"]) == 32 and linhas[-2]["visitante"] == linhas[-3]["visitante"]

    # quem veio do story preenche o formulário: a campanha vai junto até o funil do OS
    r = client.post(
        "/api/v1/contatos",
        json={"nome": "Carla Story", "email": "carla@fazenda.com", "fazenda": "Fazenda Story",
              "campanha": {"fonte": "ig", "campanha": "story-dez"}},
        headers={"user-agent": IG},
    )  # fmt: skip
    assert r.status_code == 202, r.text
    assert um(admin, "select campanha from interno.contatos where nome = 'Carla Story'") == (
        "story-dez"
    )
    assert container.crm.importar_entradas() >= 1

    vendas = _pessoa(client, admin, "Vera", ["comercial"])
    painel = client.get("/api/v1/os/campanhas", params={"dias": 7}, headers=vendas["h"]).json()
    story_linha = next(o for o in painel["origens"] if o["campanha"] == "story-dez")
    assert story_linha == {"fonte": "instagram", "campanha": "story-dez", "visitas": 2,
                           "visitantes": 1, "contatos": 1, "clientes": 0}  # fmt: skip
    assert any(o["fonte"] == "direto" for o in painel["origens"])
    assert len(painel["serie"]) == 7 and painel["serie"][-1]["visitantes"] >= 2
    assert painel["contatos"] >= 1 and painel["visitantes"] >= 2
    # visitas antigas, fora do período, entram só no total desde o início
    admin.execute(
        "insert into interno.visitas_site (dia, visitante, pagina)"
        " values (current_date - 60, 'antiga', '/')"
    )
    depois = client.get("/api/v1/os/campanhas", params={"dias": 1}, headers=vendas["h"]).json()
    assert depois["visitantes"] == depois["visitantes_hoje"] == painel["visitantes_hoje"] >= 2
    assert depois["visitantes_total"] == painel["visitantes_total"] + 1
    assert depois["desde"] < painel["desde"]
    carla = next(ct for ct in painel["pedidos"] if ct["nome"] == "Carla Story")
    assert carla["fonte"] == "instagram" and carla["conta_id"] is not None
    hist = client.get(f"/api/v1/os/historico/conta/{carla['conta_id']}", headers=vendas["h"]).json()
    assert any("instagram · story-dez" in h["texto"] for h in hist)

    # sem login não vê; o expurgo apaga o sal de dias anteriores
    assert client.get("/api/v1/os/campanhas").status_code == 401
    admin.execute("insert into interno.visitas_sal values ('2000-01-01', 'velho')")
    container.campanhas.expurgar()
    assert um(admin, "select count(*) from interno.visitas_sal where dia < current_date - 1") == 0
