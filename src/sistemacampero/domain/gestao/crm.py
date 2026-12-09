"""Serrano OS: contas (lead → cliente), pessoas de contato e oportunidades (funil)."""

from __future__ import annotations

import re
from enum import StrEnum

from sistemacampero.domain.errors import Invalido


class Estagio(StrEnum):
    LEAD = "lead"
    NEGOCIACAO = "negociacao"
    CLIENTE = "cliente"
    INATIVO = "inativo"


class Origem(StrEnum):
    SITE = "site"
    INDICACAO = "indicacao"
    EVENTO = "evento"
    PROSPECCAO = "prospeccao"
    APP = "app"
    OUTRO = "outro"


class Etapa(StrEnum):
    NOVO = "novo"
    QUALIFICADO = "qualificado"
    DEMONSTRACAO = "demonstracao"
    PROPOSTA = "proposta"
    NEGOCIACAO = "negociacao"
    GANHA = "ganha"
    PERDIDA = "perdida"

    @property
    def aberta(self) -> bool:
        return self not in (Etapa.GANHA, Etapa.PERDIDA)


ROTULO_ETAPA: dict[Etapa, str] = {
    Etapa.NOVO: "Novo",
    Etapa.QUALIFICADO: "Qualificado",
    Etapa.DEMONSTRACAO: "Demonstração",
    Etapa.PROPOSTA: "Proposta",
    Etapa.NEGOCIACAO: "Negociação",
    Etapa.GANHA: "Ganha",
    Etapa.PERDIDA: "Perdida",
}

# Chance padrão de fechar em cada etapa: dá o valor ponderado do funil.
PROBABILIDADE: dict[Etapa, int] = {
    Etapa.NOVO: 10,
    Etapa.QUALIFICADO: 25,
    Etapa.DEMONSTRACAO: 40,
    Etapa.PROPOSTA: 60,
    Etapa.NEGOCIACAO: 80,
    Etapa.GANHA: 100,
    Etapa.PERDIDA: 0,
}


def estagio_apos_etapa(atual: Estagio, etapa: Etapa) -> Estagio:
    """Como a etapa de uma oportunidade move a conta: ganhou vira cliente; lead que avançou
    no funil passa a negociação. Cliente e inativo não regridem por causa do funil."""
    if etapa is Etapa.GANHA:
        return Estagio.CLIENTE
    if atual is Estagio.LEAD and etapa.aberta and etapa is not Etapa.NOVO:
        return Estagio.NEGOCIACAO
    return atual


_SO_DIGITOS = re.compile(r"\D")


def normalizar_documento(valor: str | None) -> str | None:
    """CPF (11) ou CNPJ (14 dígitos); guarda só os dígitos."""
    if valor is None or not valor.strip():
        return None
    digitos = _SO_DIGITOS.sub("", valor)
    if len(digitos) not in (11, 14):
        raise Invalido(
            "Documento deve ser um CPF (11) ou CNPJ (14 dígitos).", codigo="OS_DOCUMENTO"
        )
    return digitos


def normalizar_uf(valor: str | None) -> str | None:
    if valor is None or not valor.strip():
        return None
    uf = valor.strip().upper()
    if not re.fullmatch(r"[A-Z]{2}", uf):
        raise Invalido("UF deve ter 2 letras.", codigo="OS_UF")
    return uf
