"""Serrano OS: colaboradores, linha do tempo e auditoria interna (schema ``gestao``)."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any
from uuid import UUID

import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb

from sistemacampero.domain.errors import Conflito, NaoEncontrado
from sistemacampero.infrastructure.persistence.db import Database

_COLUNAS = (
    "id, usuario_id, email, nome, papeis, permissoes, ativo, ultimo_acesso_em, criado_em,"
    " atualizado_em"
)
_EDITAVEIS = {"nome", "papeis", "permissoes", "ativo"}


class PostgresColaboradores:
    def __init__(self, db: Database) -> None:
        self._db = db

    def por_usuario(self, usuario_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_COLUNAS} from gestao.colaboradores where usuario_id = %s",
                (usuario_id,),
            ).fetchone()

    def vincular_por_email(self, email: str, usuario_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"update gestao.colaboradores set usuario_id = %s"
                f" where email = %s and usuario_id is null returning {_COLUNAS}",
                (usuario_id, email),
            ).fetchone()

    def marcar_acesso(self, colaborador_id: UUID) -> None:
        # Uma escrita por minuto no máximo: o OS consulta isto a cada requisição.
        with self._db.transacao(None) as conn:
            conn.execute(
                "update gestao.colaboradores set ultimo_acesso_em = now() where id = %s"
                " and (ultimo_acesso_em is null or ultimo_acesso_em < now() - interval '1 minute')",
                (colaborador_id,),
            )

    def listar(self) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_COLUNAS} from gestao.colaboradores order by ativo desc, nome"
            ).fetchall()

    def obter(self, colaborador_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_COLUNAS} from gestao.colaboradores where id = %s", (colaborador_id,)
            ).fetchone()

    def criar(
        self, email: str, nome: str, papeis: list[str], ajustes: dict[str, str]
    ) -> dict[str, Any]:
        try:
            with self._db.transacao(None) as conn:
                # Se a pessoa já entrou no app alguma vez, o vínculo já sai pronto.
                linha = conn.execute(
                    f"insert into gestao.colaboradores (email, nome, papeis, permissoes, usuario_id)"
                    f" values (%s, %s, %s, %s, gestao.usuario_livre_por_email(%s))"
                    f" returning {_COLUNAS}",
                    (email, nome, papeis, Jsonb(ajustes), email),
                ).fetchone()
        except psycopg.errors.UniqueViolation:
            raise Conflito(
                "Já existe um colaborador com este e-mail.", codigo="OS_EMAIL_EM_USO"
            ) from None
        assert linha is not None
        return linha

    def atualizar(self, colaborador_id: UUID, campos: dict[str, Any]) -> dict[str, Any]:
        invalidos = set(campos) - _EDITAVEIS
        assert not invalidos, invalidos
        valores = {k: Jsonb(v) if k == "permissoes" else v for k, v in campos.items()}
        atribuicoes = sql.SQL(", ").join(
            sql.SQL("{} = {}").format(sql.Identifier(k), sql.Placeholder(k)) for k in valores
        )
        consulta = sql.SQL(
            "update gestao.colaboradores set {} where id = {} returning " + _COLUNAS
        ).format(atribuicoes, sql.Placeholder("id"))
        with self._db.transacao(None) as conn:
            linha = conn.execute(consulta, {**valores, "id": colaborador_id}).fetchone()
        if linha is None:
            raise NaoEncontrado("Colaborador não encontrado.", codigo="OS_COLABORADOR_INEXISTENTE")
        return linha

    def admins_ativos(self) -> list[UUID]:
        with self._db.transacao(None) as conn:
            linhas = conn.execute(
                "select id from gestao.colaboradores where ativo and 'admin' = any(papeis)"
            ).fetchall()
        return [UUID(str(linha["id"])) for linha in linhas]

    # ------------------------------------------------------------------ auditoria interna
    def auditoria(self, limite: int, antes_de: int | None) -> list[dict[str, Any]]:
        """Alterações feitas no OS (organizacao_id nulo), com o nome de quem fez."""
        with self._db.transacao(None) as conn:
            return conn.execute(
                "select a.id, a.acao, a.recurso_tipo, a.recurso_id, a.dados, host(a.ip) as ip,"
                " a.request_id, a.criado_em, a.ator_id, c.nome as ator_nome"
                " from interno.auditoria a"
                " left join gestao.colaboradores c on c.usuario_id = a.ator_id"
                " where a.organizacao_id is null and a.recurso_tipo like 'os.%%'"
                " and (%s::bigint is null or a.id < %s)"
                " order by a.id desc limit %s",
                (antes_de, antes_de, limite),
            ).fetchall()


class PostgresHistorico:
    def __init__(self, db: Database) -> None:
        self._db = db

    def registrar(
        self,
        entidade: str,
        entidade_id: str,
        tipo: str,
        texto: str,
        dados: Mapping[str, Any],
        autor_id: UUID | None,
    ) -> dict[str, Any]:
        with self._db.transacao(None) as conn:
            linha = conn.execute(
                "insert into gestao.historico (entidade, entidade_id, tipo, texto, dados, autor_id)"
                " values (%s, %s, %s, %s, %s, %s)"
                " returning id, entidade, entidade_id, tipo, texto, dados, autor_id, criado_em",
                (entidade, entidade_id, tipo, texto, Jsonb(dict(dados)), autor_id),
            ).fetchone()
        assert linha is not None
        return linha

    def obter_registro(self, registro_id: int) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                "select id, entidade, entidade_id, tipo, autor_id, excluido_em"
                " from gestao.historico where id = %s",
                (registro_id,),
            ).fetchone()

    def excluir_registro(self, registro_id: int, por: UUID) -> None:
        """Apaga o texto e marca quem excluiu; a linha fica para a conversa fazer sentido."""
        with self._db.transacao(None) as conn:
            conn.execute(
                "update gestao.historico set texto = '', dados = '{}',"
                " excluido_em = now(), excluido_por = %s"
                " where id = %s and excluido_em is null",
                (por, registro_id),
            )

    def listar(
        self, entidade: str, entidade_id: str, limite: int, antes_de: int | None
    ) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute(
                "select h.id, h.entidade, h.entidade_id, h.tipo, h.texto, h.dados, h.autor_id,"
                " c.nome as autor_nome, h.criado_em, h.excluido_em, x.nome as excluido_por_nome"
                " from gestao.historico h left join gestao.colaboradores c on c.id = h.autor_id"
                " left join gestao.colaboradores x on x.id = h.excluido_por"
                " where h.entidade = %s and h.entidade_id = %s"
                " and (%s::bigint is null or h.id < %s)"
                " order by h.id desc limit %s",
                (entidade, entidade_id, antes_de, antes_de, limite),
            ).fetchall()
