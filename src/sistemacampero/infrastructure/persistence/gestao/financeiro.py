"""Serrano OS: lançamentos financeiros e categorias (schema ``gestao``)."""

from __future__ import annotations

from datetime import date
from typing import Any
from uuid import UUID

from psycopg import sql

from sistemacampero.infrastructure.persistence.db import Database

_LANC = """
    l.id, l.tipo, l.descricao, l.valor_centavos, l.vencimento, l.status, l.pago_em,
    l.categoria_id, l.conta_id, l.forma, l.recorrencia, l.origem_id, l.observacao,
    l.criado_por, l.criado_em, l.atualizado_em,
    cat.nome as categoria_nome, c.nome as conta_nome, cr.nome as criado_por_nome
"""
_DE = """
    from gestao.lancamentos l
    left join gestao.categorias_financeiras cat on cat.id = l.categoria_id
    left join gestao.contas c on c.id = l.conta_id
    left join gestao.colaboradores cr on cr.id = l.criado_por
"""
CAMPOS = {
    "tipo", "descricao", "valor_centavos", "vencimento", "status", "pago_em", "categoria_id",
    "conta_id", "forma", "recorrencia", "observacao",
}  # fmt: skip


class PostgresFinanceiro:
    def __init__(self, db: Database) -> None:
        self._db = db

    # ------------------------------------------------------------------ categorias
    def categorias(self) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute(
                "select id, nome, tipo, ativo from gestao.categorias_financeiras"
                " order by tipo, ativo desc, nome"
            ).fetchall()

    def obter_categoria(self, categoria_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                "select id, nome, tipo, ativo from gestao.categorias_financeiras where id = %s",
                (categoria_id,),
            ).fetchone()

    def salvar_categoria(
        self, categoria_id: UUID | None, nome: str, tipo: str, ativo: bool
    ) -> dict[str, Any]:
        with self._db.transacao(None) as conn:
            if categoria_id is None:
                linha = conn.execute(
                    "insert into gestao.categorias_financeiras (nome, tipo) values (%s, %s)"
                    " on conflict (tipo, nome) do update set ativo = true"
                    " returning id, nome, tipo, ativo",
                    (nome, tipo),
                ).fetchone()
            else:
                linha = conn.execute(
                    "update gestao.categorias_financeiras set nome = %s, ativo = %s"
                    " where id = %s returning id, nome, tipo, ativo",
                    (nome, ativo, categoria_id),
                ).fetchone()
        assert linha is not None
        return linha

    # ------------------------------------------------------------------ lançamentos
    def listar(
        self,
        *,
        de: date | None = None,
        ate: date | None = None,
        tipo: str | None = None,
        status: str | None = None,
        categoria_id: UUID | None = None,
        conta_id: UUID | None = None,
        busca: str | None = None,
        atrasados: bool = False,
    ) -> list[dict[str, Any]]:
        filtros: list[str] = ["true"]
        params: list[Any] = []
        for cond, valor in (
            ("l.vencimento >= %s", de), ("l.vencimento < %s", ate), ("l.tipo = %s", tipo),
            ("l.status = %s", status), ("l.categoria_id = %s", categoria_id),
            ("l.conta_id = %s", conta_id),
        ):  # fmt: skip
            if valor is not None:
                filtros.append(cond)
                params.append(valor)
        if atrasados:
            filtros.append("l.status = 'pendente' and l.vencimento < gestao.hoje()")
        if busca:
            filtros.append("(l.descricao ilike %s or c.nome ilike %s)")
            params += [f"%{busca}%", f"%{busca}%"]
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_LANC} {_DE} where {' and '.join(filtros)}"
                " order by l.vencimento, l.tipo, l.criado_em limit 2000",
                params,
            ).fetchall()

    def obter(self, lancamento_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_LANC} {_DE} where l.id = %s", (lancamento_id,)
            ).fetchone()

    def criar(self, campos: dict[str, Any]) -> UUID:
        nomes = list(campos)
        consulta = sql.SQL("insert into gestao.lancamentos ({}) values ({}) returning id").format(
            sql.SQL(", ").join(sql.Identifier(k) for k in nomes),
            sql.SQL(", ").join(sql.Placeholder() for _ in nomes),
        )
        with self._db.transacao(None) as conn:
            linha = conn.execute(consulta, [campos[k] for k in nomes]).fetchone()
        assert linha is not None
        return UUID(str(linha["id"]))

    def atualizar(self, lancamento_id: UUID, campos: dict[str, Any]) -> None:
        nomes = [k for k in campos if k in CAMPOS]
        if not nomes:
            return
        consulta = sql.SQL("update gestao.lancamentos set {} where id = %s").format(
            sql.SQL(", ").join(sql.SQL("{} = %s").format(sql.Identifier(k)) for k in nomes)
        )
        with self._db.transacao(None) as conn:
            conn.execute(consulta, [*(campos[k] for k in nomes), lancamento_id])

    def remover(self, lancamento_id: UUID) -> None:
        with self._db.transacao(None) as conn:
            conn.execute("delete from gestao.lancamentos where id = %s", (lancamento_id,))

    def existe_proximo(self, origem_id: UUID, vencimento: date) -> bool:
        with self._db.transacao(None) as conn:
            return (
                conn.execute(
                    "select 1 from gestao.lancamentos where origem_id = %s and vencimento = %s",
                    (origem_id, vencimento),
                ).fetchone()
                is not None
            )

    # ------------------------------------------------------------------ resumo
    def resumo(self, de: date, ate: date) -> dict[str, Any]:
        with self._db.transacao(None) as conn:
            mes = conn.execute(
                """select
                    coalesce(sum(valor_centavos) filter (where tipo = 'receita'), 0)::bigint as receitas,
                    coalesce(sum(valor_centavos) filter (where tipo = 'despesa'), 0)::bigint as despesas,
                    coalesce(sum(valor_centavos) filter (where tipo = 'receita' and status = 'pago'), 0)::bigint
                        as recebido,
                    coalesce(sum(valor_centavos) filter (where tipo = 'despesa' and status = 'pago'), 0)::bigint
                        as pago
                   from gestao.lancamentos
                   where status <> 'cancelado' and vencimento >= %s and vencimento < %s""",
                (de, ate),
            ).fetchone()
            atraso = conn.execute(
                """select
                    count(*) filter (where tipo = 'receita') as receber_qtd,
                    coalesce(sum(valor_centavos) filter (where tipo = 'receita'), 0)::bigint as receber,
                    count(*) filter (where tipo = 'despesa') as pagar_qtd,
                    coalesce(sum(valor_centavos) filter (where tipo = 'despesa'), 0)::bigint as pagar
                   from gestao.lancamentos
                   where status = 'pendente' and vencimento < gestao.hoje()"""
            ).fetchone()
            categorias = conn.execute(
                """select l.tipo, coalesce(cat.nome, 'Sem categoria') as nome,
                          sum(l.valor_centavos)::bigint as total
                   from gestao.lancamentos l
                   left join gestao.categorias_financeiras cat on cat.id = l.categoria_id
                   where l.status <> 'cancelado' and l.vencimento >= %s and l.vencimento < %s
                   group by l.tipo, cat.nome order by l.tipo, total desc""",
                (de, ate),
            ).fetchall()
            meses = conn.execute(
                """select to_char(date_trunc('month', vencimento), 'YYYY-MM') as mes,
                          coalesce(sum(valor_centavos) filter (where tipo = 'receita'), 0)::bigint
                              as receitas,
                          coalesce(sum(valor_centavos) filter (where tipo = 'despesa'), 0)::bigint
                              as despesas
                   from gestao.lancamentos
                   where status <> 'cancelado'
                     and vencimento >= (date_trunc('month', %s::date) - interval '5 months')
                     and vencimento < %s
                   group by 1 order by 1""",
                (de, ate),
            ).fetchall()
        return {
            **dict(mes or {}), "atrasados": dict(atraso or {}), "categorias": categorias,
            "meses": meses,
        }  # fmt: skip

    def vencendo_hoje(self, hoje: date) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute(
                "select id, tipo, descricao, valor_centavos, vencimento from gestao.lancamentos"
                " where status = 'pendente' and vencimento <= %s order by vencimento",
                (hoje,),
            ).fetchall()
