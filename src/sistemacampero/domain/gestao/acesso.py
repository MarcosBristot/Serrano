"""Serrano OS: colaboradores, papéis e permissão por módulo.

Cada colaborador tem um ou mais papéis; o nível de acesso a um módulo é o maior entre os
papéis. Ajustes individuais (``ajustes``) sobrepõem o padrão, para mais ou para menos.
Ex.: COO = papéis ``operacao`` + ``financeiro``.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from enum import StrEnum
from uuid import UUID

from sistemacampero.domain.errors import Invalido, Proibido


class Modulo(StrEnum):
    INICIO = "inicio"
    COMERCIAL = "comercial"
    CLIENTES = "clientes"
    PROJETOS = "projetos"  # projetos, etapas e tarefas
    ASSINATURAS = "assinaturas"
    DOCUMENTOS = "documentos"
    FINANCEIRO = "financeiro"
    CONFIGURACOES = "configuracoes"  # equipe, permissões, modelos e auditoria


class Nivel(StrEnum):
    NENHUM = "nenhum"
    LER = "ler"
    EDITAR = "editar"

    @property
    def peso(self) -> int:
        return _PESO[self]

    def cobre(self, exigido: Nivel) -> bool:
        return self.peso >= exigido.peso


_PESO = {Nivel.NENHUM: 0, Nivel.LER: 1, Nivel.EDITAR: 2}


class PapelOS(StrEnum):
    ADMIN = "admin"
    COMERCIAL = "comercial"
    OPERACAO = "operacao"
    FINANCEIRO = "financeiro"


ROTULO_PAPEL: dict[PapelOS, str] = {
    PapelOS.ADMIN: "Administrador",
    PapelOS.COMERCIAL: "Comercial",
    PapelOS.OPERACAO: "Operação",
    PapelOS.FINANCEIRO: "Financeiro",
}

_E, _L, _N = Nivel.EDITAR, Nivel.LER, Nivel.NENHUM
M = Modulo

MATRIZ: dict[PapelOS, dict[Modulo, Nivel]] = {
    PapelOS.ADMIN: dict.fromkeys(Modulo, _E),
    PapelOS.COMERCIAL: {
        M.INICIO: _L, M.COMERCIAL: _E, M.CLIENTES: _E, M.PROJETOS: _E,
        M.ASSINATURAS: _L, M.DOCUMENTOS: _E, M.FINANCEIRO: _N, M.CONFIGURACOES: _N,
    },
    PapelOS.OPERACAO: {
        M.INICIO: _L, M.COMERCIAL: _L, M.CLIENTES: _E, M.PROJETOS: _E,
        M.ASSINATURAS: _L, M.DOCUMENTOS: _E, M.FINANCEIRO: _N, M.CONFIGURACOES: _N,
    },
    PapelOS.FINANCEIRO: {
        M.INICIO: _L, M.COMERCIAL: _L, M.CLIENTES: _L, M.PROJETOS: _L,
        M.ASSINATURAS: _E, M.DOCUMENTOS: _E, M.FINANCEIRO: _E, M.CONFIGURACOES: _N,
    },
}  # fmt: skip


def validar_papeis(papeis: Iterable[str]) -> list[PapelOS]:
    try:
        lista = sorted({PapelOS(p) for p in papeis})
    except ValueError:
        raise Invalido(
            "Papel inválido. Use admin, comercial, operacao ou financeiro.",
            codigo="OS_PAPEL_INVALIDO",
        ) from None
    if not lista:
        raise Invalido("Informe ao menos um papel.", codigo="OS_PAPEL_INVALIDO")
    return lista


def validar_ajustes(ajustes: Mapping[str, str]) -> dict[Modulo, Nivel]:
    try:
        return {Modulo(m): Nivel(n) for m, n in ajustes.items()}
    except ValueError:
        raise Invalido(
            "Ajuste de permissão inválido: use um módulo conhecido e nenhum, ler ou editar.",
            codigo="OS_PERMISSAO_INVALIDA",
        ) from None


def permissoes_efetivas(
    papeis: Iterable[PapelOS], ajustes: Mapping[Modulo, Nivel] | None = None
) -> dict[Modulo, Nivel]:
    efetivas = dict.fromkeys(Modulo, Nivel.NENHUM)
    for papel in papeis:
        for modulo, nivel in MATRIZ[papel].items():
            if nivel.peso > efetivas[modulo].peso:
                efetivas[modulo] = nivel
    efetivas.update(ajustes or {})
    return efetivas


@dataclass(frozen=True, slots=True)
class Colaborador:
    id: UUID
    email: str
    nome: str
    papeis: tuple[PapelOS, ...]
    ajustes: Mapping[Modulo, Nivel] = field(default_factory=dict)
    ativo: bool = True
    usuario_id: UUID | None = None

    @property
    def permissoes(self) -> dict[Modulo, Nivel]:
        return permissoes_efetivas(self.papeis, self.ajustes)

    @property
    def admin(self) -> bool:
        return PapelOS.ADMIN in self.papeis

    def pode(self, modulo: Modulo, nivel: Nivel = Nivel.LER) -> bool:
        return self.ativo and self.permissoes[modulo].cobre(nivel)

    def exigir(self, modulo: Modulo, nivel: Nivel = Nivel.LER) -> None:
        if not self.pode(modulo, nivel):
            raise Proibido(
                f"Seu acesso não permite {'alterar' if nivel is Nivel.EDITAR else 'ver'}"
                f" o módulo '{modulo}'.",
                codigo="OS_SEM_PERMISSAO",
                modulo=str(modulo),
                nivel=str(nivel),
            )


# Linha do tempo: quem pode ver/registrar em cada tipo de registro.
MODULO_DA_ENTIDADE: dict[str, Modulo] = {
    "colaborador": Modulo.CONFIGURACOES,
    "conta": Modulo.CLIENTES,
    "oportunidade": Modulo.COMERCIAL,
    "projeto": Modulo.PROJETOS,
    "tarefa": Modulo.PROJETOS,
    "reuniao": Modulo.INICIO,
    "assinatura": Modulo.ASSINATURAS,
    "documento": Modulo.DOCUMENTOS,
    "lancamento": Modulo.FINANCEIRO,
}


def modulo_da_entidade(entidade: str) -> Modulo:
    try:
        return MODULO_DA_ENTIDADE[entidade]
    except KeyError:
        raise Invalido(f"Entidade desconhecida: '{entidade}'.", codigo="OS_ENTIDADE") from None
