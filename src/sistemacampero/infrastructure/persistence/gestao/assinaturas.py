"""Serrano OS: assinaturas dos clientes e as cobranças geradas no financeiro."""

from __future__ import annotations

from datetime import date
from typing import Any
from uuid import UUID

from psycopg import sql

from sistemacampero.infrastructure.persistence.db import Database

_ASS = """
    a.id, a.conta_id, a.plano, a.valor_centavos, a.ciclo, a.status, a.inicio,
    a.proxima_cobranca, a.fim, a.maquinas, a.forma, a.responsavel_id, a.observacao,
    a.cancelada_em, a.motivo_cancelamento, a.criado_por, a.criado_em, a.atualizado_em,
    c.nome as conta_nome, c.organizacao_id, r.nome as responsavel_nome,
    coalesce(atr.qtd, 0) as cobrancas_atrasadas, coalesce(atr.valor, 0)::bigint as valor_atrasado
"""
_DE = """
    from gestao.assinaturas a
    join gestao.contas c on c.id = a.conta_id
    left join gestao.colaboradores r on r.id = a.responsavel_id
    left join lateral (
        select count(*) as qtd, sum(l.valor_centavos) as valor
        from gestao.lancamentos l
        where l.assinatura_id = a.id and l.status = 'pendente' and l.vencimento < gestao.hoje()
    ) atr on true
"""
CAMPOS = {
    "plano", "valor_centavos", "ciclo", "status", "inicio", "proxima_cobranca", "fim",
    "maquinas", "forma", "responsavel_id", "observacao", "cancelada_em", "motivo_cancelamento",
}  # fmt: skip
_MESES = (
    "case a.ciclo when 'mensal' then 1 when 'trimestral' then 3 when 'semestral' then 6 else 12 end"
)


class PostgresAssinaturas:
    def __init__(self, db: Database) -> None:
        self._db = db

    def listar(
        self,
        *,
        status: str | None = None,
        conta_id: UUID | None = None,
        busca: str | None = None,
    ) -> list[dict[str, Any]]:
        filtros = ["true"]
        params: list[Any] = []
        if status == "em_atraso":
            filtros.append("coalesce(atr.qtd, 0) > 0")
        elif status is not None:
            filtros.append("a.status = %s")
            params.append(status)
        if conta_id is not None:
            filtros.append("a.conta_id = %s")
            params.append(conta_id)
        if busca:
            filtros.append("(c.nome ilike %s or a.plano ilike %s)")
            params += [f"%{busca}%", f"%{busca}%"]
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_ASS} {_DE} where {' and '.join(filtros)}"
                " order by (a.status = 'cancelada'), c.nome limit 1000",
                params,
            ).fetchall()

    def obter(self, assinatura_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(f"select {_ASS} {_DE} where a.id = %s", (assinatura_id,)).fetchone()

    def conta_existe(self, conta_id: UUID) -> bool:
        with self._db.transacao(None) as conn:
            return (
                conn.execute("select 1 from gestao.contas where id = %s", (conta_id,)).fetchone()
                is not None
            )

    def criar(self, campos: dict[str, Any]) -> UUID:
        nomes = list(campos)
        consulta = sql.SQL("insert into gestao.assinaturas ({}) values ({}) returning id").format(
            sql.SQL(", ").join(sql.Identifier(k) for k in nomes),
            sql.SQL(", ").join(sql.Placeholder() for _ in nomes),
        )
        with self._db.transacao(None) as conn:
            linha = conn.execute(consulta, [campos[k] for k in nomes]).fetchone()
        assert linha is not None
        return UUID(str(linha["id"]))

    def atualizar(self, assinatura_id: UUID, campos: dict[str, Any]) -> None:
        nomes = [k for k in campos if k in CAMPOS]
        if not nomes:
            return
        consulta = sql.SQL("update gestao.assinaturas set {} where id = %s").format(
            sql.SQL(", ").join(sql.SQL("{} = %s").format(sql.Identifier(k)) for k in nomes)
        )
        with self._db.transacao(None) as conn:
            conn.execute(consulta, [*(campos[k] for k in nomes), assinatura_id])

    # ------------------------------------------------------------------ cobranças
    def categoria_assinaturas(self) -> UUID | None:
        with self._db.transacao(None) as conn:
            linha = conn.execute(
                "select id from gestao.categorias_financeiras"
                " where tipo = 'receita' and nome = 'Assinaturas'"
            ).fetchone()
        return UUID(str(linha["id"])) if linha else None

    def para_cobrar(self, ate: date) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_ASS} {_DE} where a.status = 'ativa' and a.proxima_cobranca <= %s"
                " and a.valor_centavos > 0"
                " and (a.fim is null or a.proxima_cobranca <= a.fim) order by a.proxima_cobranca",
                (ate,),
            ).fetchall()

    def registrar_cobranca(
        self, assinatura_id: UUID, lancamento: dict[str, Any], proxima: date | None
    ) -> UUID | None:
        """Cria o lançamento (uma vez por vencimento) e avança a próxima cobrança, juntos."""
        nomes = list(lancamento)
        consulta = sql.SQL(
            "insert into gestao.lancamentos ({}) values ({})"
            " on conflict (assinatura_id, vencimento) where assinatura_id is not null do nothing"
            " returning id"
        ).format(
            sql.SQL(", ").join(sql.Identifier(k) for k in nomes),
            sql.SQL(", ").join(sql.Placeholder() for _ in nomes),
        )
        with self._db.transacao(None) as conn:
            linha = conn.execute(consulta, [lancamento[k] for k in nomes]).fetchone()
            conn.execute(
                "update gestao.assinaturas set proxima_cobranca = %s where id = %s",
                (proxima, assinatura_id),
            )
        return UUID(str(linha["id"])) if linha else None

    def cobrancas(self, assinatura_id: UUID) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute(
                "select id, descricao, valor_centavos, vencimento, status, pago_em, forma"
                " from gestao.lancamentos where assinatura_id = %s order by vencimento desc"
                " limit 60",
                (assinatura_id,),
            ).fetchall()

    def produto(self, organizacao_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                "select * from gestao.organizacoes_produto(%s)", (organizacao_id,)
            ).fetchone()

    # ------------------------------------------------------------------ indicadores
    def resumo(self, hoje: date) -> dict[str, Any]:
        with self._db.transacao(None) as conn:
            geral = conn.execute(
                f"""select
                    coalesce(sum(round(a.valor_centavos::numeric / {_MESES}))
                        filter (where a.status = 'ativa'), 0)::bigint as mrr,
                    count(*) filter (where a.status = 'ativa') as ativas,
                    count(*) filter (where a.status = 'teste') as teste,
                    count(*) filter (where a.status = 'pausada') as pausadas,
                    count(*) filter (where a.status = 'cancelada'
                        and a.cancelada_em >= date_trunc('month', %(h)s::date)) as canceladas_mes,
                    count(*) filter (where a.status <> 'teste'
                        and a.inicio >= date_trunc('month', %(h)s::date)) as novas_mes,
                    count(*) filter (where a.status = 'ativa' and a.fim is not null
                        and a.fim between %(h)s and %(h)s::date + 30) as renovar_30d
                   from gestao.assinaturas a""",
                {"h": hoje},
            ).fetchone()
            atraso = conn.execute(
                """select count(*) as qtd, coalesce(sum(valor_centavos), 0)::bigint as valor
                   from gestao.lancamentos
                   where assinatura_id is not null and status = 'pendente'
                     and vencimento < %s""",
                (hoje,),
            ).fetchone()
            # Receita recorrente mensal no fim de cada um dos últimos 12 meses (valores atuais).
            historico = conn.execute(
                f"""select to_char(m, 'YYYY-MM') as mes,
                       coalesce(sum(round(a.valor_centavos::numeric / {_MESES})), 0)::bigint
                           as mrr
                   from generate_series(
                       date_trunc('month', %(h)s::date) - interval '11 months',
                       date_trunc('month', %(h)s::date), interval '1 month') m
                   left join gestao.assinaturas a
                          on a.status <> 'teste'
                         and a.inicio <= (m + interval '1 month - 1 day')::date
                         and (a.cancelada_em is null
                              or a.cancelada_em > (m + interval '1 month - 1 day')::date)
                         and not (a.status = 'pausada' and m = date_trunc('month', %(h)s::date))
                   group by m order by m""",
                {"h": hoje},
            ).fetchall()
            planos = conn.execute(
                f"""select a.plano, count(*) as qtd,
                       sum(round(a.valor_centavos::numeric / {_MESES}))::bigint as mrr
                   from gestao.assinaturas a where a.status = 'ativa'
                   group by a.plano order by mrr desc""",
            ).fetchall()
        return {**dict(geral or {}), "em_atraso": dict(atraso or {}), "historico": historico,
                "planos": planos}  # fmt: skip

    def para_avisar(self, hoje: date) -> list[dict[str, Any]]:
        """Renovações em até 30 dias, testes terminando em até 3 e cobranças com 5+ dias de atraso."""
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"""select {_ASS},
                       (select min(l.vencimento) from gestao.lancamentos l
                         where l.assinatura_id = a.id and l.status = 'pendente'
                           and l.vencimento < %(h)s::date - 4) as atraso_desde
                   {_DE}
                   where (a.status = 'ativa' and a.fim between %(h)s and %(h)s::date + 30)
                      or (a.status = 'teste' and a.fim between %(h)s and %(h)s::date + 3)
                      or exists (select 1 from gestao.lancamentos l
                                  where l.assinatura_id = a.id and l.status = 'pendente'
                                    and l.vencimento < %(h)s::date - 4)""",
                {"h": hoje},
            ).fetchall()
