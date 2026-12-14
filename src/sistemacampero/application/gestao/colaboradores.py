"""Serrano OS: entrada do colaborador, equipe interna e linha do tempo."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any, Protocol
from uuid import UUID

from sistemacampero.domain.errors import Conflito, Invalido, NaoEncontrado, Proibido
from sistemacampero.domain.gestao.acesso import (
    Colaborador,
    Modulo,
    Nivel,
    PapelOS,
    validar_ajustes,
    validar_papeis,
)
from sistemacampero.domain.tenancy import Principal

TIPOS_HISTORICO = {"nota", "ligacao", "reuniao", "email", "whatsapp", "mudanca", "sistema"}


class RepositorioColaboradores(Protocol):
    def por_usuario(self, usuario_id: UUID) -> dict[str, Any] | None: ...
    def vincular_por_email(self, email: str, usuario_id: UUID) -> dict[str, Any] | None: ...
    def marcar_acesso(self, colaborador_id: UUID) -> None: ...
    def listar(self) -> list[dict[str, Any]]: ...
    def obter(self, colaborador_id: UUID) -> dict[str, Any] | None: ...
    def criar(
        self, email: str, nome: str, papeis: list[str], ajustes: dict[str, str]
    ) -> dict[str, Any]: ...
    def atualizar(self, colaborador_id: UUID, campos: dict[str, Any]) -> dict[str, Any]: ...
    def admins_ativos(self) -> list[UUID]: ...


class RepositorioHistorico(Protocol):
    def registrar(
        self,
        entidade: str,
        entidade_id: str,
        tipo: str,
        texto: str,
        dados: Mapping[str, Any],
        autor_id: UUID | None,
    ) -> dict[str, Any]: ...
    def listar(
        self, entidade: str, entidade_id: str, limite: int, antes_de: int | None
    ) -> list[dict[str, Any]]: ...
    def obter_registro(self, registro_id: int) -> dict[str, Any] | None: ...
    def excluir_registro(self, registro_id: int, por: UUID) -> None: ...


def colaborador_de(linha: Mapping[str, Any]) -> Colaborador:
    return Colaborador(
        id=linha["id"],
        email=linha["email"],
        nome=linha["nome"],
        papeis=tuple(validar_papeis(linha["papeis"])),
        ajustes=validar_ajustes(linha.get("permissoes") or {}),
        ativo=bool(linha["ativo"]),
        usuario_id=linha.get("usuario_id"),
    )


def _email(valor: str) -> str:
    email = valor.strip().lower()
    if "@" not in email or len(email) > 254:
        raise Invalido("E-mail inválido.", codigo="EMAIL_INVALIDO")
    return email


class ServicoColaboradores:
    def __init__(self, repo: RepositorioColaboradores, historico: RepositorioHistorico) -> None:
        self._repo = repo
        self._historico = historico

    # ------------------------------------------------------------------ entrada
    def entrar(self, quem: Principal) -> Colaborador:
        """Colaborador do usuário logado. No primeiro acesso, o vínculo é feito pelo e-mail."""
        linha = self._repo.por_usuario(quem.usuario_id)
        if linha is None and quem.email:
            linha = self._repo.vincular_por_email(quem.email.lower(), quem.usuario_id)
            if linha is not None:
                self._historico.registrar(
                    "colaborador", str(linha["id"]), "sistema",
                    "Primeiro acesso ao Bolicho Serrano.", {}, linha["id"],
                )  # fmt: skip
        if linha is None:
            raise Proibido(
                "Este login não está cadastrado na equipe da Serrano.",
                codigo="OS_NAO_COLABORADOR",
            )
        colaborador = colaborador_de(linha)
        if not colaborador.ativo:
            raise Proibido("Seu acesso ao Bolicho Serrano está desativado.", codigo="OS_INATIVO")
        self._repo.marcar_acesso(colaborador.id)
        return colaborador

    # ------------------------------------------------------------------ equipe
    def listar(self) -> list[dict[str, Any]]:
        return self._repo.listar()

    def criar(
        self,
        autor: Colaborador,
        email: str,
        nome: str,
        papeis: list[str],
        ajustes: Mapping[str, str] | None = None,
    ) -> dict[str, Any]:
        autor.exigir(Modulo.CONFIGURACOES, Nivel.EDITAR)
        lista = [str(p) for p in validar_papeis(papeis)]
        ajustes_ok = {str(m): str(n) for m, n in validar_ajustes(ajustes or {}).items()}
        novo = self._repo.criar(_email(email), nome.strip(), lista, ajustes_ok)
        self._historico.registrar(
            "colaborador", str(novo["id"]), "mudanca",
            f"{autor.nome} cadastrou {novo['nome']} ({', '.join(lista)}).",
            {"papeis": lista, "permissoes": ajustes_ok}, autor.id,
        )  # fmt: skip
        return novo

    def atualizar(
        self, autor: Colaborador, colaborador_id: UUID, campos: Mapping[str, Any]
    ) -> dict[str, Any]:
        autor.exigir(Modulo.CONFIGURACOES, Nivel.EDITAR)
        atual = self._repo.obter(colaborador_id)
        if atual is None:
            raise NaoEncontrado("Colaborador não encontrado.", codigo="OS_COLABORADOR_INEXISTENTE")
        mudancas: dict[str, Any] = {}
        if campos.get("nome") is not None:
            mudancas["nome"] = str(campos["nome"]).strip()
        if campos.get("papeis") is not None:
            mudancas["papeis"] = [str(p) for p in validar_papeis(campos["papeis"])]
        if campos.get("permissoes") is not None:
            mudancas["permissoes"] = {
                str(m): str(n) for m, n in validar_ajustes(campos["permissoes"]).items()
            }
        if campos.get("ativo") is not None:
            mudancas["ativo"] = bool(campos["ativo"])
            if not mudancas["ativo"] and colaborador_id == autor.id:
                raise Conflito(
                    "Você não pode desativar o próprio acesso.", codigo="OS_AUTO_DESATIVAR"
                )
        if not mudancas:
            return atual

        perde_admin = (
            "papeis" in mudancas and PapelOS.ADMIN.value not in mudancas["papeis"]
        ) or mudancas.get("ativo") is False
        era_admin_ativo = PapelOS.ADMIN.value in atual["papeis"] and atual["ativo"]
        if perde_admin and era_admin_ativo and self._repo.admins_ativos() == [colaborador_id]:
            raise Conflito(
                "É preciso manter ao menos um administrador ativo.", codigo="OS_ULTIMO_ADMIN"
            )

        novo = self._repo.atualizar(colaborador_id, mudancas)
        antes = {k: atual.get(k) for k in mudancas}
        self._historico.registrar(
            "colaborador", str(colaborador_id), "mudanca",
            f"{autor.nome} alterou {', '.join(sorted(mudancas))} de {novo['nome']}.",
            {"antes": antes, "depois": mudancas}, autor.id,
        )  # fmt: skip
        return novo

    # ------------------------------------------------------------------ linha do tempo
    def registrar_no_historico(
        self, autor: Colaborador, entidade: str, entidade_id: str, tipo: str, texto: str
    ) -> dict[str, Any]:
        if tipo not in TIPOS_HISTORICO - {"mudanca", "sistema"}:
            raise Invalido(
                "Tipo de registro inválido: nota, ligacao, reuniao, email ou whatsapp.",
                codigo="OS_HISTORICO_TIPO",
            )
        texto = texto.strip()
        if not texto:
            raise Invalido("Escreva o registro.", codigo="OS_HISTORICO_VAZIO")
        return self._historico.registrar(entidade, entidade_id, tipo, texto, {}, autor.id)

    def registro_do_historico(self, registro_id: int) -> dict[str, Any]:
        linha = self._historico.obter_registro(registro_id)
        if linha is None:
            raise NaoEncontrado("Registro não encontrado.", codigo="OS_HISTORICO_INEXISTENTE")
        return linha

    def excluir_do_historico(self, quem: Colaborador, registro_id: int) -> None:
        """Comentários e contatos registrados à mão: só quem escreveu ou um administrador."""
        linha = self.registro_do_historico(registro_id)
        if linha["tipo"] in ("mudanca", "sistema"):
            raise Proibido(
                "Registros automáticos não podem ser excluídos.", codigo="OS_HISTORICO_AUTOMATICO"
            )
        if linha["excluido_em"] is not None:
            return
        if linha["autor_id"] != quem.id and not quem.pode(Modulo.CONFIGURACOES, Nivel.EDITAR):
            raise Proibido(
                "Só quem escreveu ou um administrador pode excluir.", codigo="OS_SEM_PERMISSAO"
            )
        self._historico.excluir_registro(registro_id, quem.id)

    def historico(
        self, entidade: str, entidade_id: str, limite: int = 50, antes_de: int | None = None
    ) -> list[dict[str, Any]]:
        return self._historico.listar(entidade, entidade_id, min(max(limite, 1), 200), antes_de)
