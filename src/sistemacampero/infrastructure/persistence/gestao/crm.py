"""Serrano OS: contas, pessoas, oportunidades e leitura do produto (schema ``gestao``)."""

from __future__ import annotations

from typing import Any
from uuid import UUID

import psycopg
from psycopg import sql

from sistemacampero.domain.errors import Conflito
from sistemacampero.infrastructure.persistence.db import Database

_CONTA = """
    c.id, c.nome, c.documento, c.email, c.telefone, c.cidade, c.uf, c.hectares, c.maquinas,
    c.marcas, c.estagio, c.origem, c.observacoes, c.responsavel_id, c.organizacao_id,
    c.criado_em, c.atualizado_em, r.nome as responsavel_nome, o.nome as organizacao_nome
"""
_DE_CONTA = """
    from gestao.contas c
    left join gestao.colaboradores r on r.id = c.responsavel_id
    left join public.organizacoes o on o.id = c.organizacao_id
"""
_OPORTUNIDADE = """
    op.id, op.conta_id, op.titulo, op.etapa, op.plano_codigo, op.ciclo, op.maquinas,
    op.valor_mensal_centavos, op.previsao_fechamento, op.motivo_perda, op.origem,
    op.responsavel_id, op.fechada_em, op.criado_em, op.atualizado_em,
    c.nome as conta_nome, r.nome as responsavel_nome, pl.nome as plano_nome
"""
_DE_OPORTUNIDADE = """
    from gestao.oportunidades op
    join gestao.contas c on c.id = op.conta_id
    left join gestao.colaboradores r on r.id = op.responsavel_id
    left join public.planos pl on pl.codigo = op.plano_codigo
"""
_PESSOA = "id, conta_id, nome, cargo, telefone, email, principal, criado_em"

CAMPOS_CONTA = {
    "nome", "documento", "email", "telefone", "cidade", "uf", "hectares", "maquinas", "marcas",
    "estagio", "origem", "observacoes", "responsavel_id", "organizacao_id",
}  # fmt: skip
CAMPOS_OPORTUNIDADE = {
    "titulo", "etapa", "plano_codigo", "ciclo", "maquinas", "valor_mensal_centavos",
    "previsao_fechamento", "motivo_perda", "origem", "responsavel_id", "fechada_em",
}  # fmt: skip
CAMPOS_PESSOA = {"nome", "cargo", "telefone", "email", "principal"}


def _set(campos: dict[str, Any], permitidos: set[str]) -> tuple[sql.Composed, list[Any]]:
    nomes = [k for k in campos if k in permitidos]
    trecho = sql.SQL(", ").join(sql.SQL("{} = %s").format(sql.Identifier(k)) for k in nomes)
    return trecho, [campos[k] for k in nomes]


def _insert(tabela: str, campos: dict[str, Any]) -> tuple[sql.Composed, list[Any]]:
    nomes = list(campos)
    consulta = sql.SQL("insert into gestao.{} ({}) values ({}) returning id").format(
        sql.Identifier(tabela),
        sql.SQL(", ").join(sql.Identifier(k) for k in nomes),
        sql.SQL(", ").join(sql.Placeholder() for _ in nomes),
    )
    return consulta, [campos[k] for k in nomes]


class PostgresCrm:
    def __init__(self, db: Database) -> None:
        self._db = db

    # ------------------------------------------------------------------ contas
    def listar_contas(
        self, estagio: str | None, busca: str | None, responsavel_id: UUID | None
    ) -> list[dict[str, Any]]:
        filtros: list[str] = []
        params: list[Any] = []
        if estagio:
            filtros.append("c.estagio = %s")
            params.append(estagio)
        if responsavel_id:
            filtros.append("c.responsavel_id = %s")
            params.append(responsavel_id)
        if busca:
            filtros.append(
                "(c.nome ilike %s or c.cidade ilike %s or c.email ilike %s or c.documento like %s)"
            )
            termo = f"%{busca}%"
            params += [termo, termo, termo, f"%{busca}%"]
        onde = f"where {' and '.join(filtros)}" if filtros else ""
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"""select {_CONTA},
                    (select count(*) from gestao.oportunidades op
                      where op.conta_id = c.id and op.etapa not in ('ganha', 'perdida'))
                      as oportunidades_abertas,
                    (select max(h.criado_em) from gestao.historico h
                      where h.entidade = 'conta' and h.entidade_id = c.id::text
                        and h.excluido_em is null)
                      as ultima_interacao_em
                {_DE_CONTA} {onde}
                order by c.atualizado_em desc limit 500""",
                params,
            ).fetchall()

    def obter_conta(self, conta_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_CONTA} {_DE_CONTA} where c.id = %s", (conta_id,)
            ).fetchone()

    def criar_conta(self, campos: dict[str, Any]) -> UUID:
        consulta, valores = _insert("contas", campos)
        try:
            with self._db.transacao(None) as conn:
                linha = conn.execute(consulta, valores).fetchone()
        except psycopg.errors.UniqueViolation as e:
            raise Conflito(
                "Esta organização do app já está vinculada a outra conta.",
                codigo="OS_ORGANIZACAO_VINCULADA",
            ) from e
        assert linha is not None
        return UUID(str(linha["id"]))

    def atualizar_conta(self, conta_id: UUID, campos: dict[str, Any]) -> None:
        trecho, valores = _set(campos, CAMPOS_CONTA)
        if not valores:
            return
        try:
            with self._db.transacao(None) as conn:
                conn.execute(
                    sql.SQL("update gestao.contas set {} where id = %s").format(trecho),
                    [*valores, conta_id],
                )
        except psycopg.errors.UniqueViolation as e:
            raise Conflito(
                "Esta organização do app já está vinculada a outra conta.",
                codigo="OS_ORGANIZACAO_VINCULADA",
            ) from e

    # ------------------------------------------------------------------ pessoas
    def pessoas(self, conta_id: UUID) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_PESSOA} from gestao.pessoas where conta_id = %s"
                " order by principal desc, nome",
                (conta_id,),
            ).fetchall()

    def obter_pessoa(self, pessoa_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_PESSOA} from gestao.pessoas where id = %s", (pessoa_id,)
            ).fetchone()

    def criar_pessoa(self, conta_id: UUID, campos: dict[str, Any]) -> dict[str, Any]:
        consulta, valores = _insert("pessoas", {"conta_id": conta_id, **campos})
        with self._db.transacao(None) as conn:
            linha = conn.execute(consulta, valores).fetchone()
            assert linha is not None
            if campos.get("principal"):
                self._unico_principal(conn, conta_id, linha["id"])
            return (
                conn.execute(
                    f"select {_PESSOA} from gestao.pessoas where id = %s", (linha["id"],)
                ).fetchone()
                or {}
            )

    def atualizar_pessoa(self, pessoa_id: UUID, campos: dict[str, Any]) -> dict[str, Any]:
        trecho, valores = _set(campos, CAMPOS_PESSOA)
        with self._db.transacao(None) as conn:
            if valores:
                conn.execute(
                    sql.SQL("update gestao.pessoas set {} where id = %s").format(trecho),
                    [*valores, pessoa_id],
                )
            linha = conn.execute(
                f"select {_PESSOA} from gestao.pessoas where id = %s", (pessoa_id,)
            ).fetchone()
            assert linha is not None
            if campos.get("principal"):
                self._unico_principal(conn, linha["conta_id"], pessoa_id)
            return linha

    def remover_pessoa(self, pessoa_id: UUID) -> None:
        with self._db.transacao(None) as conn:
            conn.execute("delete from gestao.pessoas where id = %s", (pessoa_id,))

    @staticmethod
    def _unico_principal(conn: Any, conta_id: UUID, pessoa_id: UUID) -> None:
        conn.execute(
            "update gestao.pessoas set principal = false where conta_id = %s and id <> %s",
            (conta_id, pessoa_id),
        )

    # ------------------------------------------------------------------ oportunidades
    def listar_oportunidades(
        self, conta_id: UUID | None = None, fechadas_dias: int = 60
    ) -> list[dict[str, Any]]:
        """Abertas e as fechadas nos últimos ``fechadas_dias`` (o funil não acumula histórico)."""
        filtros = [
            "(op.etapa not in ('ganha', 'perdida')"
            " or op.fechada_em > now() - make_interval(days => %s))"
        ]
        params: list[Any] = [fechadas_dias]
        if conta_id:
            filtros = ["op.conta_id = %s"]
            params = [conta_id]
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_OPORTUNIDADE} {_DE_OPORTUNIDADE} where {' and '.join(filtros)}"
                " order by op.atualizado_em desc limit 500",
                params,
            ).fetchall()

    def obter_oportunidade(self, oportunidade_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_OPORTUNIDADE} {_DE_OPORTUNIDADE} where op.id = %s", (oportunidade_id,)
            ).fetchone()

    def criar_oportunidade(self, campos: dict[str, Any]) -> UUID:
        consulta, valores = _insert("oportunidades", campos)
        with self._db.transacao(None) as conn:
            linha = conn.execute(consulta, valores).fetchone()
        assert linha is not None
        return UUID(str(linha["id"]))

    def atualizar_oportunidade(self, oportunidade_id: UUID, campos: dict[str, Any]) -> None:
        trecho, valores = _set(campos, CAMPOS_OPORTUNIDADE)
        if not valores:
            return
        with self._db.transacao(None) as conn:
            conn.execute(
                sql.SQL("update gestao.oportunidades set {} where id = %s").format(trecho),
                [*valores, oportunidade_id],
            )

    def remover_oportunidade(self, oportunidade_id: UUID) -> None:
        with self._db.transacao(None) as conn:
            conn.execute("delete from gestao.oportunidades where id = %s", (oportunidade_id,))

    def preco_plano(self, codigo: str) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                "select codigo, nome, preco_mensal_centavos, preco_anual_centavos,"
                " sob_consulta from public.planos where codigo = %s",
                (codigo,),
            ).fetchone()

    def planos(self) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute(
                "select codigo, nome, max_maquinas, preco_mensal_centavos, preco_anual_centavos,"
                " sob_consulta from public.planos order by ordem nulls last, codigo"
            ).fetchall()

    # ------------------------------------------------------------------ produto
    def organizacoes_produto(self, org: UUID | None = None) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute("select * from gestao.organizacoes_produto(%s)", (org,)).fetchall()

    # ------------------------------------------------------------------ automações
    def importar_contatos_site(self) -> list[dict[str, Any]]:
        """Cada contato novo do site vira conta (lead) + pessoa + oportunidade. Idempotente."""
        criados: list[dict[str, Any]] = []
        with self._db.transacao(None) as conn:
            conn.execute("select pg_advisory_xact_lock(hashtext('gestao.importar_site'))")
            contatos = conn.execute(
                """select ct.* from interno.contatos ct
                   where ct.status = 'novo'
                     and not exists (select 1 from gestao.contas c where c.contato_site_id = ct.id)
                   order by ct.criado_em limit 200"""
            ).fetchall()
            for ct in contatos:
                conta = conn.execute(
                    """insert into gestao.contas (nome, email, telefone, hectares, maquinas,
                         origem, contato_site_id, observacoes)
                       values (%s, %s, %s, %s, %s, 'site', %s, %s) returning id""",
                    (
                        ct["fazenda"] or ct["nome"],
                        ct["email"],
                        ct["telefone"],
                        ct["hectares"],
                        ct["maquinas"],
                        ct["id"],
                        ct["mensagem"],
                    ),
                ).fetchone()
                assert conta is not None
                conn.execute(
                    """insert into gestao.pessoas (conta_id, nome, email, telefone, principal)
                       values (%s, %s, %s, %s, true)""",
                    (conta["id"], ct["nome"], ct["email"], ct["telefone"]),
                )
                op = conn.execute(
                    """insert into gestao.oportunidades (conta_id, titulo, maquinas, origem,
                         criado_em)
                       values (%s, 'Contato pelo site', %s, 'site', %s) returning id""",
                    (conta["id"], ct["maquinas"], ct["criado_em"]),
                ).fetchone()
                assert op is not None
                criados.append(
                    {"conta_id": conta["id"], "oportunidade_id": op["id"], "contato": ct}
                )
        return criados

    def importar_pedidos_plano(self) -> list[dict[str, Any]]:
        """Pedido de plano feito no app vira oportunidade na conta da organização."""
        criados: list[dict[str, Any]] = []
        with self._db.transacao(None) as conn:
            conn.execute("select pg_advisory_xact_lock(hashtext('gestao.importar_pedidos'))")
            pedidos = conn.execute("select * from gestao.pedidos_sem_oportunidade()").fetchall()
            for p in pedidos:
                conta = conn.execute(
                    "select id, estagio from gestao.contas where organizacao_id = %s",
                    (p["organizacao_id"],),
                ).fetchone()
                if conta is None:
                    conta = conn.execute(
                        """insert into gestao.contas (nome, telefone, estagio, origem,
                             organizacao_id)
                           values (%s, %s, 'negociacao', 'app', %s) returning id, estagio""",
                        (p["organizacao_nome"], p["telefone"], p["organizacao_id"]),
                    ).fetchone()
                elif conta["estagio"] == "lead":
                    conn.execute(
                        "update gestao.contas set estagio = 'negociacao' where id = %s",
                        (conta["id"],),
                    )
                assert conta is not None
                plano = conn.execute(
                    "select nome, preco_mensal_centavos, preco_anual_centavos, sob_consulta"
                    " from public.planos where codigo = %s",
                    (p["plano_codigo"],),
                ).fetchone()
                valor = None
                if plano and not plano["sob_consulta"]:
                    valor = (
                        round(plano["preco_anual_centavos"] / 12)
                        if p["ciclo"] == "anual" and plano["preco_anual_centavos"]
                        else plano["preco_mensal_centavos"]
                    )
                nome_plano = plano["nome"] if plano else p["plano_codigo"]
                op = conn.execute(
                    """insert into gestao.oportunidades (conta_id, titulo, etapa, plano_codigo,
                         ciclo, valor_mensal_centavos, origem, pedido_assinatura_id, criado_em)
                       values (%s, %s, 'qualificado', %s, %s, %s, 'app', %s, %s)
                       returning id""",
                    (
                        conta["id"],
                        f"Pedido do plano {nome_plano} ({p['ciclo']})",
                        p["plano_codigo"],
                        p["ciclo"],
                        valor,
                        p["id"],
                        p["criado_em"],
                    ),
                ).fetchone()
                assert op is not None
                criados.append({"conta_id": conta["id"], "oportunidade_id": op["id"], "pedido": p})
        return criados

    # ------------------------------------------------------------------ resumo
    def resumo_comercial(self) -> dict[str, Any]:
        with self._db.transacao(None) as conn:
            linha = conn.execute(
                """select
                    (select count(*) from gestao.contas where estagio = 'lead') as leads,
                    (select count(*) from gestao.contas where estagio = 'negociacao')
                        as em_negociacao,
                    (select count(*) from gestao.contas where estagio = 'cliente') as clientes,
                    (select count(*) from gestao.oportunidades
                      where etapa not in ('ganha', 'perdida')) as oportunidades_abertas,
                    (select count(*) from gestao.oportunidades
                      where etapa = 'ganha' and fechada_em >= date_trunc('month', now()))
                        as ganhas_no_mes,
                    (select count(*) from gestao.oportunidades
                      where etapa = 'novo' and responsavel_id is null) as sem_responsavel,
                    (select count(*) from gestao.oportunidades
                      where etapa not in ('ganha', 'perdida')
                        and previsao_fechamento < gestao.hoje()) as atrasadas
                """
            ).fetchone()
        return dict(linha or {})
