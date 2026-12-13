"""Arquivos enviados não rodam código no navegador, e o limite do site usa o IP real."""

from __future__ import annotations

from typing import Any

from sistemacampero.application.gestao.documentos import tipo_do_arquivo
from sistemacampero.interfaces.api.protecao import ip_real


def test_tipo_vem_da_extensao_e_nunca_do_navegador() -> None:
    assert tipo_do_arquivo("ataque.html") == ("application/octet-stream", False)
    assert tipo_do_arquivo("desenho.SVG") == ("application/octet-stream", False)
    assert tipo_do_arquivo("sem-extensao") == ("application/octet-stream", False)
    assert tipo_do_arquivo("Relatório.PDF") == ("application/pdf", True)
    assert tipo_do_arquivo("foto.jpeg") == ("image/jpeg", True)
    assert tipo_do_arquivo("planilha.xlsx")[1] is False


def test_ip_do_cloudflare_vale_mais_que_o_forwarded() -> None:
    scope: dict[str, Any] = {
        "client": ("172.18.0.5", 5555),
        "headers": [(b"x-forwarded-for", b"1.1.1.1"), (b"cf-connecting-ip", b"200.10.20.30")],
    }
    ip_real(scope)
    assert scope["client"] == ("200.10.20.30", 5555)
    sem: dict[str, Any] = {"client": ("10.0.0.1", 1), "headers": []}
    ip_real(sem)
    assert sem["client"] == ("10.0.0.1", 1)
