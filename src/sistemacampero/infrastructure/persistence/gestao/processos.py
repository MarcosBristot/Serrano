"""Serrano OS: modelos de processo e feed de atividades do time (schema ``gestao``)."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from sistemacampero.infrastructure.persistence.db import Database

_ETAPA = (
    "e.id, e.modelo_id, e.ordem, e.titulo, e.descricao, e.responsavel_id, e.dias_prazo,"
    " e.prioridade, e.itens, r.nome as responsavel_nome"
)
_CAMPOS_ETAPA = ("titulo", "descricao", "responsavel_id", "dias_prazo", "prioridade", "itens")


class PostgresProcessos:
    def __init__(self, db: Database) -> None:
        self._db = db

    def listar(self, incluir_inativos: bool) -> list[dict[str, Any]]:
        with self._db.transacao(None) as conn:
            return conn.execute(
                """select m.id, m.nome, m.descricao, m.cor, m.ativo, m.criado_em, m.atualizado_em,
                          (select count(*) from gestao.modelo_etapas e where e.modelo_id = m.id)
                              as etapas,
                          (select count(*) from gestao.projetos p where p.modelo_id = m.id)
                              as usos,
                          (select count(*) from gestao.projetos p
                            where p.modelo_id = m.id and p.status = 'ativo') as em_andamento
                   from gestao.modelos_processo m
                   where %s or m.ativo
                   order by m.ativo desc, m.nome""",
                (incluir_inativos,),
            ).fetchall()

    def obter(self, modelo_id: UUID) -> dict[str, Any] | None:
        with self._db.transacao(None) as conn:
            m = conn.execute(
                "select id, nome, descricao, cor, ativo, criado_em, atualizado_em"
                " from gestao.modelos_processo where id = %s",
                (modelo_id,),
            ).fetchone()
            if m is None:
                return None
            etapas = conn.execute(
                f"select {_ETAPA} from gestao.modelo_etapas e"
                " left join gestao.colaboradores r on r.id = e.responsavel_id"
                " where e.modelo_id = %s order by e.ordem, e.titulo",
                (modelo_id,),
            ).fetchall()
        return {**m, "etapas": etapas}

    def salvar(
        self,
        modelo_id: UUID | None,
        campos: dict[str, Any],
        etapas: list[dict[str, Any]],
        autor_id: UUID,
    ) -> UUID:
        """Cria ou substitui o modelo inteiro (cabeçalho + etapas), numa transação."""
        with self._db.transacao(None) as conn:
            if modelo_id is None:
                linha = conn.execute(
                    "insert into gestao.modelos_processo (nome, descricao, cor, criado_por)"
                    " values (%s, %s, %s, %s) returning id",
                    (campos["nome"], campos.get("descricao"), campos.get("cor", "broto"), autor_id),
                ).fetchone()
                assert linha is not None
                modelo_id = UUID(str(linha["id"]))
            else:
                conn.execute(
                    "update gestao.modelos_processo set nome = %s, descricao = %s, cor = %s,"
                    " ativo = %s where id = %s",
                    (
                        campos["nome"], campos.get("descricao"), campos.get("cor", "broto"),
                        campos.get("ativo", True), modelo_id,
                    ),
                )  # fmt: skip
                conn.execute("delete from gestao.modelo_etapas where modelo_id = %s", (modelo_id,))
            for ordem, e in enumerate(etapas):
                conn.execute(
                    "insert into gestao.modelo_etapas (modelo_id, ordem, titulo, descricao,"
                    " responsavel_id, dias_prazo, prioridade, itens)"
                    " values (%s, %s, %s, %s, %s, %s, %s, %s)",
                    (modelo_id, ordem, *(e.get(k) for k in _CAMPOS_ETAPA)),
                )
        return modelo_id

    def vincular_projeto(self, projeto_id: UUID, modelo_id: UUID) -> None:
        with self._db.transacao(None) as conn:
            conn.execute(
                "update gestao.projetos set modelo_id = %s where id = %s", (modelo_id, projeto_id)
            )

    def atividades(
        self,
        entidades: list[str],
        autor_id: UUID | None,
        entidade: str | None,
        antes_de: int | None,
        limite: int,
        leitor_id: UUID | None = None,
    ) -> list[dict[str, Any]]:
        """Histórico de todo o OS, mais recente primeiro, com o nome do item afetado."""
        with self._db.transacao(None) as conn:
            return conn.execute(
                """select h.id, h.entidade, h.entidade_id, h.tipo, h.texto, h.criado_em,
                          h.autor_id, a.nome as autor_nome,
                          coalesce(
                              t.titulo, p.nome, c.nome, o.titulo, col.nome, reu.titulo,
                              lan.descricao, doc.titulo
                          )
                              as alvo_nome
                   from gestao.historico h
                   left join gestao.colaboradores a on a.id = h.autor_id
                   left join gestao.tarefas t
                          on h.entidade = 'tarefa' and t.id::text = h.entidade_id
                   left join gestao.projetos p
                          on h.entidade = 'projeto' and p.id::text = h.entidade_id
                   left join gestao.contas c
                          on h.entidade = 'conta' and c.id::text = h.entidade_id
                   left join gestao.oportunidades o
                          on h.entidade = 'oportunidade' and o.id::text = h.entidade_id
                   left join gestao.colaboradores col
                          on h.entidade = 'colaborador' and col.id::text = h.entidade_id
                   left join gestao.reunioes reu
                          on h.entidade = 'reuniao' and reu.id::text = h.entidade_id
                   left join gestao.lancamentos lan
                          on h.entidade = 'lancamento' and lan.id::text = h.entidade_id
                   left join gestao.documentos doc
                          on h.entidade = 'documento' and doc.id::text = h.entidade_id
                   where h.entidade = any(%s)
                     and h.excluido_em is null
                     and (%s::uuid is null or h.autor_id = %s)
                     and (%s::text is null or h.entidade = %s)
                     and (%s::bigint is null or h.id < %s)
                     and (doc.id is null or not doc.restrito
                          or %s::uuid is null or doc.criado_por = %s)
                   order by h.id desc limit %s""",
                (
                    entidades, autor_id, autor_id, entidade, entidade, antes_de, antes_de,
                    leitor_id, leitor_id, limite,
                ),
            ).fetchall()  # fmt: skip
