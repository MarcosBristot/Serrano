"""Serrano OS: reuniões do time (schema ``gestao``)."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from psycopg import sql

from sistemacampero.infrastructure.persistence.db import Database

_REUNIAO = """
    r.id, r.titulo, r.inicio, r.duracao_min, r.local, r.participantes, r.pauta, r.ata,
    r.conta_id, r.projeto_id, r.criado_por, r.criado_em, r.atualizado_em,
    cr.nome as criado_por_nome, c.nome as conta_nome, p.nome as projeto_nome,
    coalesce((select array_agg(col.nome order by col.nome) from gestao.colaboradores col
              where col.id = any(r.participantes)), '{}') as participantes_nomes,
    (select count(*) from gestao.tarefas t where t.reuniao_id = r.id) as encaminhamentos,
    (select count(*) from gestao.tarefas t where t.reuniao_id = r.id
       and t.status in ('feito', 'cancelada')) as encaminhamentos_feitos
"""
_DE = """
    from gestao.reunioes r
    left join gestao.colaboradores cr on cr.id = r.criado_por
    left join gestao.contas c on c.id = r.conta_id
    left join gestao.projetos p on p.id = r.projeto_id
"""
CAMPOS = {
    "titulo", "inicio", "duracao_min", "local", "participantes", "pauta", "ata", "conta_id",
    "projeto_id",
}  # fmt: skip


class PostgresReunioes:
    def __init__(self, db: Database) -> None:
        self._db = db

    def listar(
        self, de: datetime | None, ate: datetime | None, participante: UUID | None
    ) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_REUNIAO} {_DE}"
                " where (%s::timestamptz is null or r.inicio >= %s)"
                " and (%s::timestamptz is null or r.inicio < %s)"
                " and (%s::uuid is null or %s = any(r.participantes) or r.criado_por = %s)"
                " order by r.inicio desc limit 500",
                (de, de, ate, ate, participante, participante, participante),
            ).fetchall()

    def obter(self, reuniao_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_REUNIAO} {_DE} where r.id = %s", (reuniao_id,)
            ).fetchone()

    def criar(self, campos: dict[str, Any]) -> UUID:
        nomes = list(campos)
        consulta = sql.SQL("insert into gestao.reunioes ({}) values ({}) returning id").format(
            sql.SQL(", ").join(sql.Identifier(k) for k in nomes),
            sql.SQL(", ").join(sql.Placeholder() for _ in nomes),
        )
        with self._db.transacao(None) as conn:
            linha = conn.execute(consulta, [campos[k] for k in nomes]).fetchone()
        assert linha is not None
        return UUID(str(linha["id"]))

    def atualizar(self, reuniao_id: UUID, campos: dict[str, Any]) -> None:
        nomes = [k for k in campos if k in CAMPOS]
        if not nomes:
            return
        consulta = sql.SQL("update gestao.reunioes set {} where id = %s").format(
            sql.SQL(", ").join(sql.SQL("{} = %s").format(sql.Identifier(k)) for k in nomes)
        )
        with self._db.transacao(None) as conn:
            conn.execute(consulta, [*(campos[k] for k in nomes), reuniao_id])

    def remover(self, reuniao_id: UUID) -> None:
        with self._db.transacao(None) as conn:
            conn.execute("delete from gestao.reunioes where id = %s", (reuniao_id,))
