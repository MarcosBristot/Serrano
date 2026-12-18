"""Serrano OS: tarefas, checklist, projetos e notificações (schema ``gestao``)."""

from __future__ import annotations

from datetime import date
from typing import Any
from uuid import UUID

from psycopg import sql

from sistemacampero.infrastructure.persistence.db import Database

_TAREFA = """
    t.id, t.titulo, t.descricao, t.status, t.prioridade, t.responsavel_id, t.projeto_id,
    t.conta_id, t.oportunidade_id, t.prazo, t.etiquetas, t.recorrencia, t.origem_id,
    t.concluida_em, t.criado_por, t.criado_em, t.atualizado_em, t.reuniao_id,
    r.nome as responsavel_nome, cr.nome as criado_por_nome, p.nome as projeto_nome,
    p.cor as projeto_cor, c.nome as conta_nome,
    (select count(*) from gestao.tarefa_itens i where i.tarefa_id = t.id) as itens_total,
    (select count(*) from gestao.tarefa_itens i where i.tarefa_id = t.id and i.feito)
        as itens_feitos,
    (select count(*) from gestao.historico h
      where h.entidade = 'tarefa' and h.entidade_id = t.id::text and h.tipo = 'nota'
        and h.excluido_em is null)
        as comentarios,
    (select count(*) from gestao.documentos d where d.tarefa_id = t.id) as anexos
"""
_DE_TAREFA = """
    from gestao.tarefas t
    left join gestao.colaboradores r on r.id = t.responsavel_id
    left join gestao.colaboradores cr on cr.id = t.criado_por
    left join gestao.projetos p on p.id = t.projeto_id
    left join gestao.contas c on c.id = t.conta_id
"""
_PROJETO = """
    p.id, p.nome, p.descricao, p.status, p.cor, p.responsavel_id, p.conta_id, p.prazo,
    p.criado_por, p.criado_em, p.atualizado_em, r.nome as responsavel_nome,
    c.nome as conta_nome,
    coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome) order by pr.ordem)
              from gestao.projeto_responsaveis pr
              join gestao.colaboradores x on x.id = pr.colaborador_id
              where pr.projeto_id = p.id), '[]'::jsonb) as responsaveis,
    (select count(*) from gestao.tarefas t where t.projeto_id = p.id) as tarefas_total,
    (select count(*) from gestao.tarefas t where t.projeto_id = p.id and t.status = 'feito')
        as tarefas_feitas,
    (select count(*) from gestao.tarefas t where t.projeto_id = p.id
      and t.status not in ('feito', 'cancelada') and t.prazo < gestao.hoje()) as tarefas_atrasadas
"""
_DE_PROJETO = """
    from gestao.projetos p
    left join gestao.colaboradores r on r.id = p.responsavel_id
    left join gestao.contas c on c.id = p.conta_id
"""

CAMPOS_TAREFA = {
    "titulo", "descricao", "status", "prioridade", "responsavel_id", "projeto_id", "conta_id",
    "oportunidade_id", "prazo", "etiquetas", "recorrencia", "concluida_em", "reuniao_id",
}  # fmt: skip
CAMPOS_PROJETO = {"nome", "descricao", "status", "cor", "responsavel_id", "conta_id", "prazo"}


def _update(tabela: str, campos: dict[str, Any], permitidos: set[str]) -> tuple[Any, list[Any]]:
    nomes = [k for k in campos if k in permitidos]
    consulta = sql.SQL("update gestao.{} set {} where id = %s").format(
        sql.Identifier(tabela),
        sql.SQL(", ").join(sql.SQL("{} = %s").format(sql.Identifier(k)) for k in nomes),
    )
    return consulta, [campos[k] for k in nomes]


def _insert(tabela: str, campos: dict[str, Any]) -> tuple[Any, list[Any]]:
    nomes = list(campos)
    consulta = sql.SQL("insert into gestao.{} ({}) values ({}) returning id").format(
        sql.Identifier(tabela),
        sql.SQL(", ").join(sql.Identifier(k) for k in nomes),
        sql.SQL(", ").join(sql.Placeholder() for _ in nomes),
    )
    return consulta, [campos[k] for k in nomes]


def _gravar_responsaveis(conn: Any, projeto_id: UUID, ids: list[UUID]) -> None:
    """Troca a lista inteira; a ordem é a escolhida na tela (a primeira é o dono padrão)."""
    conn.execute("delete from gestao.projeto_responsaveis where projeto_id = %s", (projeto_id,))
    for ordem, colaborador_id in enumerate(ids):
        conn.execute(
            "insert into gestao.projeto_responsaveis (projeto_id, colaborador_id, ordem)"
            " values (%s, %s, %s)",
            (projeto_id, colaborador_id, ordem),
        )


class PostgresTarefas:
    def __init__(self, db: Database) -> None:
        self._db = db

    # ------------------------------------------------------------------ tarefas
    def listar(
        self,
        *,
        responsavel_id: UUID | None = None,
        criado_por: UUID | None = None,
        projeto_id: UUID | None = None,
        conta_id: UUID | None = None,
        reuniao_id: UUID | None = None,
        abertas: bool | None = None,
        busca: str | None = None,
        concluidas_dias: int = 30,
    ) -> list[dict[str, Any]]:
        """Abertas sempre; concluídas/canceladas só as dos últimos ``concluidas_dias``."""
        filtros = [
            "(t.status not in ('feito', 'cancelada')"
            " or coalesce(t.concluida_em, t.atualizado_em) > now() - make_interval(days => %s))"
        ]
        params: list[Any] = [concluidas_dias]
        for coluna, valor in (
            ("t.responsavel_id", responsavel_id),
            ("t.criado_por", criado_por),
            ("t.projeto_id", projeto_id),
            ("t.conta_id", conta_id),
            ("t.reuniao_id", reuniao_id),
        ):
            if valor is not None:
                filtros.append(f"{coluna} = %s")
                params.append(valor)
        if abertas is True:
            filtros.append("t.status not in ('feito', 'cancelada')")
        elif abertas is False:
            filtros.append("t.status in ('feito', 'cancelada')")
        if busca:
            filtros.append("(t.titulo ilike %s or t.descricao ilike %s)")
            params += [f"%{busca}%", f"%{busca}%"]
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_TAREFA} {_DE_TAREFA} where {' and '.join(filtros)}"
                " order by (t.status in ('feito', 'cancelada')), t.prazo nulls last,"
                " array_position(array['urgente','alta','media','baixa'], t.prioridade),"
                " t.criado_em desc limit 1000",
                params,
            ).fetchall()

    def obter(self, tarefa_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_TAREFA} {_DE_TAREFA} where t.id = %s", (tarefa_id,)
            ).fetchone()

    def criar(self, campos: dict[str, Any], itens: list[str]) -> UUID:
        consulta, valores = _insert("tarefas", campos)
        with self._db.transacao(None) as conn:
            linha = conn.execute(consulta, valores).fetchone()
            assert linha is not None
            for ordem, texto in enumerate(itens):
                conn.execute(
                    "insert into gestao.tarefa_itens (tarefa_id, texto, ordem) values (%s, %s, %s)",
                    (linha["id"], texto, ordem),
                )
        return UUID(str(linha["id"]))

    def atualizar(self, tarefa_id: UUID, campos: dict[str, Any]) -> None:
        consulta, valores = _update("tarefas", campos, CAMPOS_TAREFA)
        if not valores:
            return
        with self._db.transacao(None) as conn:
            conn.execute(consulta, [*valores, tarefa_id])

    def remover(self, tarefa_id: UUID) -> None:
        with self._db.transacao(None) as conn:
            conn.execute("delete from gestao.tarefas where id = %s", (tarefa_id,))

    # ------------------------------------------------------------------ checklist
    def itens(self, tarefa_id: UUID) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute(
                "select id, tarefa_id, texto, feito, ordem from gestao.tarefa_itens"
                " where tarefa_id = %s order by ordem, criado_em",
                (tarefa_id,),
            ).fetchall()

    def obter_item(self, item_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                "select id, tarefa_id, texto, feito, ordem from gestao.tarefa_itens where id = %s",
                (item_id,),
            ).fetchone()

    def criar_item(self, tarefa_id: UUID, texto: str) -> dict[str, Any]:
        with self._db.transacao(None) as conn:
            linha = conn.execute(
                """insert into gestao.tarefa_itens (tarefa_id, texto, ordem)
                   values (%s, %s, coalesce((select max(ordem) + 1 from gestao.tarefa_itens
                                             where tarefa_id = %s), 0))
                   returning id, tarefa_id, texto, feito, ordem""",
                (tarefa_id, texto, tarefa_id),
            ).fetchone()
        assert linha is not None
        return linha

    def atualizar_item(self, item_id: UUID, campos: dict[str, Any]) -> None:
        consulta, valores = _update("tarefa_itens", campos, {"texto", "feito", "ordem"})
        if not valores:
            return
        with self._db.transacao(None) as conn:
            conn.execute(consulta, [*valores, item_id])

    def remover_item(self, item_id: UUID) -> None:
        with self._db.transacao(None) as conn:
            conn.execute("delete from gestao.tarefa_itens where id = %s", (item_id,))

    # ------------------------------------------------------------------ projetos
    def listar_projetos(self, status: str | None = None) -> list[dict[str, Any]]:
        onde, params = ("where p.status = %s", [status]) if status else ("", [])
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_PROJETO} {_DE_PROJETO} {onde}"
                " order by array_position(array['ativo','pausado','concluido','arquivado'],"
                " p.status), p.atualizado_em desc",
                params,
            ).fetchall()

    def obter_projeto(self, projeto_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            return conn.execute(
                f"select {_PROJETO} {_DE_PROJETO} where p.id = %s", (projeto_id,)
            ).fetchone()

    def criar_projeto(self, campos: dict[str, Any], responsaveis: list[UUID]) -> UUID:
        consulta, valores = _insert("projetos", campos)
        with self._db.transacao(None) as conn:
            linha = conn.execute(consulta, valores).fetchone()
            assert linha is not None
            projeto_id = UUID(str(linha["id"]))
            _gravar_responsaveis(conn, projeto_id, responsaveis)
        return projeto_id

    def atualizar_projeto(
        self, projeto_id: UUID, campos: dict[str, Any], responsaveis: list[UUID] | None = None
    ) -> None:
        """``responsaveis=None`` não mexe na lista."""
        consulta, valores = _update("projetos", campos, CAMPOS_PROJETO)
        if not valores:
            return
        with self._db.transacao(None) as conn:
            conn.execute(consulta, [*valores, projeto_id])
            if responsaveis is not None:
                _gravar_responsaveis(conn, projeto_id, responsaveis)

    # ------------------------------------------------------------------ notificações
    def notificar(
        self,
        colaborador_id: UUID,
        tipo: str,
        texto: str,
        link: str | None,
        autor_id: UUID | None,
        chave: str | None = None,
    ) -> bool:
        with self._db.transacao(None) as conn:
            cur = conn.execute(
                """insert into gestao.notificacoes
                     (colaborador_id, tipo, texto, link, autor_id, chave)
                   values (%s, %s, %s, %s, %s, %s)
                   on conflict (colaborador_id, chave) do nothing""",
                (colaborador_id, tipo, texto[:500], link, autor_id, chave),
            )
            return cur.rowcount > 0

    def notificacoes(self, colaborador_id: UUID, limite: int) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute(
                """select n.id, n.tipo, n.texto, n.link, n.lida_em, n.criado_em,
                          a.nome as autor_nome
                   from gestao.notificacoes n
                   left join gestao.colaboradores a on a.id = n.autor_id
                   where n.colaborador_id = %s order by n.id desc limit %s""",
                (colaborador_id, limite),
            ).fetchall()

    def nao_lidas(self, colaborador_id: UUID) -> int:
        with self._db.transacao(None) as conn:
            linha = conn.execute(
                "select count(*) as n from gestao.notificacoes"
                " where colaborador_id = %s and lida_em is null",
                (colaborador_id,),
            ).fetchone()
        return int(linha["n"]) if linha else 0

    def marcar_lidas(self, colaborador_id: UUID, ids: list[int] | None) -> None:
        with self._db.transacao(None) as conn:
            if ids is None:
                conn.execute(
                    "update gestao.notificacoes set lida_em = now()"
                    " where colaborador_id = %s and lida_em is null",
                    (colaborador_id,),
                )
            else:
                conn.execute(
                    "update gestao.notificacoes set lida_em = now()"
                    " where colaborador_id = %s and id = any(%s) and lida_em is null",
                    (colaborador_id, ids),
                )

    # ------------------------------------------------------------------ prazos e resumo
    def vencendo(self, hoje: date) -> list[dict[str, Any]]:
        """Tarefas abertas com responsável que vencem hoje ou já venceram."""
        with self._db.transacao(None) as conn:
            return conn.execute(
                """select t.id, t.titulo, t.prazo, t.responsavel_id
                   from gestao.tarefas t
                   join gestao.colaboradores r on r.id = t.responsavel_id and r.ativo
                   where t.status not in ('feito', 'cancelada') and t.prazo <= %s""",
                (hoje,),
            ).fetchall()

    def resumo(self, colaborador_id: UUID) -> dict[str, Any]:
        with self._db.transacao(None) as conn:
            linha = conn.execute(
                """select
                    count(*) filter (where responsavel_id = %(eu)s) as minhas_abertas,
                    count(*) filter (where responsavel_id = %(eu)s and prazo < gestao.hoje())
                        as minhas_atrasadas,
                    count(*) filter (where responsavel_id = %(eu)s and prazo = gestao.hoje())
                        as minhas_hoje,
                    count(*) filter (where criado_por = %(eu)s and responsavel_id <> %(eu)s)
                        as delegadas_abertas,
                    count(*) as time_abertas,
                    count(*) filter (where prazo < gestao.hoje()) as time_atrasadas,
                    count(*) filter (where responsavel_id is null) as sem_responsavel
                   from gestao.tarefas where status not in ('feito', 'cancelada')""",
                {"eu": colaborador_id},
            ).fetchone()
            por_pessoa = conn.execute(
                """select c.id, c.nome,
                          count(t.id) filter (where t.status not in ('feito', 'cancelada'))
                              as abertas,
                          count(t.id) filter (where t.status not in ('feito', 'cancelada')
                                              and t.prazo < gestao.hoje()) as atrasadas,
                          count(t.id) filter (where t.status = 'feito'
                                              and t.concluida_em > now() - interval '7 days')
                              as feitas_7d
                   from gestao.colaboradores c
                   left join gestao.tarefas t on t.responsavel_id = c.id
                   where c.ativo group by c.id, c.nome order by c.nome"""
            ).fetchall()
        return {**dict(linha or {}), "por_pessoa": por_pessoa}
