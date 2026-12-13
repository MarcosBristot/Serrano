"""Campanhas do site: registra visitas sem identificar ninguém e monta o painel do OS."""

from __future__ import annotations

import hashlib
from collections.abc import Callable
from datetime import date, timedelta
from typing import Any, Protocol

from sistemacampero.domain.errors import Invalido
from sistemacampero.domain.gestao.acesso import Colaborador, Modulo, Nivel
from sistemacampero.domain.gestao.campanhas import eh_celular, eh_robo, origem_da_visita
from sistemacampero.domain.gestao.tempo import hoje_local

RETENCAO_MESES = 13


class RepositorioCampanhas(Protocol):
    def sal_do_dia(self, dia: date) -> str: ...
    def registrar(self, visita: dict[str, Any]) -> None: ...
    def expurgar(self, hoje: date, meses: int) -> int: ...
    def painel(self, de: date, ate: date) -> dict[str, Any]: ...


class ServicoCampanhas:
    def __init__(self, repo: RepositorioCampanhas, hoje: Callable[[], date] = hoje_local) -> None:
        self._repo = repo
        self._hoje = hoje

    def registrar_visita(
        self, dados: dict[str, Any], ip: str | None, navegador: str | None
    ) -> bool:
        """Público. Não grava robôs nem pré-visualizações de link (ex.: a do Instagram)."""
        if eh_robo(navegador):
            return False
        hoje = self._hoje()
        sal = self._repo.sal_do_dia(hoje)
        visitante = hashlib.sha256(f"{sal}|{ip or ''}|{navegador or ''}".encode()).hexdigest()[:32]
        origem = origem_da_visita(
            fonte=dados.get("fonte"), meio=dados.get("meio"), campanha=dados.get("campanha"),
            conteudo=dados.get("conteudo"), referencia=dados.get("referencia"),
            navegador=navegador,
        )  # fmt: skip
        pagina = (dados.get("pagina") or "/").split("?")[0].split("#")[0][:200] or "/"
        self._repo.registrar(
            {
                "dia": hoje,
                "visitante": visitante,
                "pagina": pagina,
                "fonte": origem.fonte,
                "meio": origem.meio,
                "campanha": origem.campanha,
                "conteudo": origem.conteudo,
                "referencia": origem.referencia,
                "celular": eh_celular(navegador),
            }  # fmt: skip
        )
        return True

    def origem_do_contato(self, dados: dict[str, Any], navegador: str | None) -> dict[str, Any]:
        o = origem_da_visita(
            fonte=dados.get("fonte"), meio=dados.get("meio"), campanha=dados.get("campanha"),
            conteudo=dados.get("conteudo"), referencia=dados.get("referencia"),
            navegador=navegador,
        )  # fmt: skip
        return {
            "fonte": o.fonte, "meio": o.meio, "campanha": o.campanha, "conteudo": o.conteudo,
            "referencia": o.referencia,
        }  # fmt: skip

    def expurgar(self) -> int:
        return self._repo.expurgar(self._hoje(), RETENCAO_MESES)

    def painel(self, quem: Colaborador, dias: int = 30) -> dict[str, Any]:
        quem.exigir(Modulo.COMERCIAL, Nivel.LER)
        if not 1 <= dias <= 366:
            raise Invalido("Período inválido.", codigo="OS_PERIODO")
        ate = self._hoje()
        de = ate - timedelta(days=dias - 1)
        return {"de": de, "ate": ate, **self._repo.painel(de, ate)}
