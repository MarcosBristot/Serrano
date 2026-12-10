"""Documentos do Serrano OS: formatação de tamanho."""

from __future__ import annotations

from sistemacampero.application.gestao.documentos import tamanho_legivel


def test_tamanho_legivel() -> None:
    assert tamanho_legivel(500) == "500 B"
    assert tamanho_legivel(2048) == "2,0 KB"
    assert tamanho_legivel(5 * 1024**2 + 300 * 1024) == "5,3 MB"
