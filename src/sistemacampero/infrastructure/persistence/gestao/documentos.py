"""Serrano OS: documentos e versões (schema ``gestao``). O conteúdo dos arquivos fica no Storage."""

from __future__ import annotations

from datetime import date
from typing import Any
from uuid import UUID

from psycopg import sql

from sistemacampero.infrastructure.persistence.db import Database

_DOC = """
    d.id, d.titulo, d.tipo, d.pasta, d.descricao, d.conta_id, d.projeto_id, d.tarefa_id,
    d.validade,
    d.restrito, d.versao_atual, d.criado_por, d.atualizado_por, d.criado_em, d.atualizado_em,
    c.nome as conta_nome, p.nome as projeto_nome, cr.nome as criado_por_nome,
    au.nome as atualizado_por_nome,
    v.nome_arquivo, v.content_type, v.tamanho
"""
_DE = """
    from gestao.documentos d
    left join gestao.contas c on c.id = d.conta_id
    left join gestao.projetos p on p.id = d.projeto_id
    left join gestao.colaboradores cr on cr.id = d.criado_por
    left join gestao.colaboradores au on au.id = d.atualizado_por
    left join gestao.documento_versoes v
           on v.documento_id = d.id and v.numero = d.versao_atual
"""
CAMPOS = {
    "titulo", "pasta", "descricao", "conteudo", "conta_id", "projeto_id", "validade", "restrito",
    "versao_atual", "atualizado_por",
}  # fmt: skip


class PostgresDocumentos:
    def __init__(self, db: Database) -> None:
        self._db = db

    def listar(
        self,
        *,
        leitor_id: UUID | None,
        pasta: str | None = None,
        conta_id: UUID | None = None,
        projeto_id: UUID | None = None,
        busca: str | None = None,
        vencendo_ate: date | None = None,
        tarefa_id: UUID | None = None,
    ) -> list[dict[str, Any]]:
        """``leitor_id`` None = vê os restritos também (administrador)."""
        filtros = ["(not d.restrito or %s::uuid is null or d.criado_por = %s)"]
        params: list[Any] = [leitor_id, leitor_id]
        for cond, valor in (
            ("d.pasta = %s", pasta), ("d.conta_id = %s", conta_id),
            ("d.projeto_id = %s", projeto_id), ("d.validade <= %s", vencendo_ate),
            ("d.tarefa_id = %s", tarefa_id),
        ):  # fmt: skip
            if valor is not None:
                filtros.append(cond)
                params.append(valor)
        if busca:
            filtros.append(
                "(d.titulo ilike %s or d.descricao ilike %s or d.conteudo ilike %s"
                " or v.nome_arquivo ilike %s)"
            )
            params += [f"%{busca}%"] * 4
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_DOC} {_DE} where {' and '.join(filtros)}"
                " order by d.atualizado_em desc limit 500",
                params,
            ).fetchall()

    def contagem_por_pasta(self, leitor_id: UUID | None) -> dict[str, int]:
        with self._db.transacao(None) as conn:
            linhas = conn.execute(
                "select pasta, count(*) as n from gestao.documentos d"
                " where not d.restrito or %s::uuid is null or d.criado_por = %s group by pasta",
                (leitor_id, leitor_id),
            ).fetchall()
        return {r["pasta"]: r["n"] for r in linhas}

    def obter(self, documento_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_DOC}, d.conteudo {_DE} where d.id = %s", (documento_id,)
            ).fetchone()

    def versoes(self, documento_id: UUID) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute(
                """select v.numero, v.nome_arquivo, v.content_type, v.tamanho, v.sha256, v.nota,
                          v.criado_em, v.enviado_por, c.nome as enviado_por_nome
                   from gestao.documento_versoes v
                   left join gestao.colaboradores c on c.id = v.enviado_por
                   where v.documento_id = %s order by v.numero desc""",
                (documento_id,),
            ).fetchall()

    def versao(self, documento_id: UUID, numero: int) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                "select * from gestao.documento_versoes where documento_id = %s and numero = %s",
                (documento_id, numero),
            ).fetchone()

    def criar(self, campos: dict[str, Any]) -> UUID:
        nomes = list(campos)
        consulta = sql.SQL("insert into gestao.documentos ({}) values ({}) returning id").format(
            sql.SQL(", ").join(sql.Identifier(k) for k in nomes),
            sql.SQL(", ").join(sql.Placeholder() for _ in nomes),
        )
        with self._db.transacao(None) as conn:
            linha = conn.execute(consulta, [campos[k] for k in nomes]).fetchone()
        assert linha is not None
        return UUID(str(linha["id"]))

    def atualizar(self, documento_id: UUID, campos: dict[str, Any]) -> None:
        nomes = [k for k in campos if k in CAMPOS]
        if not nomes:
            return
        consulta = sql.SQL("update gestao.documentos set {} where id = %s").format(
            sql.SQL(", ").join(sql.SQL("{} = %s").format(sql.Identifier(k)) for k in nomes)
        )
        with self._db.transacao(None) as conn:
            conn.execute(consulta, [*(campos[k] for k in nomes), documento_id])

    def adicionar_versao(self, documento_id: UUID, dados: dict[str, Any]) -> int:
        """Grava a versão e a torna atual, numa transação (o número é o próximo livre)."""
        with self._db.transacao(None) as conn:
            linha = conn.execute(
                "select versao_atual from gestao.documentos where id = %s for update",
                (documento_id,),
            ).fetchone()
            assert linha is not None
            numero = int(linha["versao_atual"]) + 1
            conn.execute(
                """insert into gestao.documento_versoes
                     (documento_id, numero, nome_arquivo, content_type, tamanho, sha256, caminho,
                      nota, enviado_por)
                   values (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                (
                    documento_id, numero, dados["nome_arquivo"], dados["content_type"],
                    dados["tamanho"], dados["sha256"], dados["caminho"], dados.get("nota"),
                    dados["enviado_por"],
                ),
            )  # fmt: skip
            conn.execute(
                "update gestao.documentos set versao_atual = %s, atualizado_por = %s where id = %s",
                (numero, dados["enviado_por"], documento_id),
            )
        return numero

    def remover(self, documento_id: UUID) -> list[str]:
        """Apaga o documento e devolve os caminhos dos arquivos para limpar o Storage."""
        with self._db.transacao(None) as conn:
            caminhos = [
                r["caminho"]
                for r in conn.execute(
                    "select caminho from gestao.documento_versoes where documento_id = %s",
                    (documento_id,),
                ).fetchall()
            ]
            conn.execute("delete from gestao.documentos where id = %s", (documento_id,))
        return caminhos

    def caminho_em_uso(self, caminho: str) -> bool:
        with self._db.transacao(None) as conn:
            return (
                conn.execute(
                    "select 1 from gestao.documento_versoes where caminho = %s limit 1", (caminho,)
                ).fetchone()
                is not None
            )

    def vencendo(self, ate: date) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute(
                "select id, titulo, validade, criado_por, restrito from gestao.documentos"
                " where validade is not null and validade <= %s order by validade",
                (ate,),
            ).fetchall()
