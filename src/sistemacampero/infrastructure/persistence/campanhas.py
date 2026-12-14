"""Visitas do site (sem cookies) e o painel de campanhas do Serrano OS."""

from __future__ import annotations

import secrets
from datetime import date
from typing import Any

from sistemacampero.infrastructure.persistence.db import Database

# Origem de cada contato do site: a campanha gravada no formulário.
_ORIGEM_CT = "coalesce(ct.fonte, 'direto')"
_ORIGEM_V = "coalesce(v.fonte, 'direto')"


class PostgresCampanhas:
    def __init__(self, db: Database) -> None:
        self._db = db

    def sal_do_dia(self, dia: date) -> str:
        """Sal sorteado uma vez por dia; os de dias anteriores são apagados pelo expurgo."""
        with self._db.transacao(None) as conn:
            conn.execute(
                "insert into interno.visitas_sal (dia, sal) values (%s, %s)"
                " on conflict (dia) do nothing",
                (dia, secrets.token_hex(16)),
            )
            linha = conn.execute(
                "select sal from interno.visitas_sal where dia = %s", (dia,)
            ).fetchone()
        assert linha is not None
        return str(linha["sal"])

    def registrar(self, visita: dict[str, Any]) -> None:
        with self._db.transacao(None) as conn:
            conn.execute(
                "insert into interno.visitas_site (dia, visitante, pagina, fonte, meio, campanha,"
                " conteudo, referencia, celular) values (%(dia)s, %(visitante)s, %(pagina)s,"
                " %(fonte)s, %(meio)s, %(campanha)s, %(conteudo)s, %(referencia)s, %(celular)s)",
                visita,
            )

    def expurgar(self, hoje: date, meses: int) -> int:
        with self._db.transacao(None) as conn:
            conn.execute("delete from interno.visitas_sal where dia < %s", (hoje,))
            cur = conn.execute(
                "delete from interno.visitas_site where dia < %s - make_interval(months => %s)",
                (hoje, meses),
            )
        return cur.rowcount

    # ------------------------------------------------------------------ painel do OS
    def painel(self, de: date, ate: date) -> dict[str, Any]:
        p = {"de": de, "ate": ate}
        with self._db.transacao(None) as conn:
            totais = conn.execute(
                """select
                     (select count(*) from interno.visitas_site
                       where dia between %(de)s and %(ate)s) as visitas,
                     (select count(distinct (dia, visitante)) from interno.visitas_site
                       where dia between %(de)s and %(ate)s) as visitantes,
                     (select count(*) filter (where celular) from interno.visitas_site
                       where dia between %(de)s and %(ate)s) as celular,
                     (select count(*) from interno.contatos ct
                       where (ct.criado_em at time zone 'America/Sao_Paulo')::date
                             between %(de)s and %(ate)s) as contatos,
                     (select count(*) from interno.contatos ct
                       join gestao.contas c on c.contato_site_id = ct.id and c.estagio = 'cliente'
                       where (ct.criado_em at time zone 'America/Sao_Paulo')::date
                             between %(de)s and %(ate)s) as clientes,
                     (select count(distinct visitante) from interno.visitas_site
                       where dia = %(ate)s) as visitantes_hoje,
                     (select count(distinct (dia, visitante)) from interno.visitas_site)
                       as visitantes_total,
                     (select min(dia) from interno.visitas_site) as desde""",
                p,
            ).fetchone()
            origens = conn.execute(
                f"""with v as (
                      select {_ORIGEM_V} as fonte, coalesce(v.campanha, '') as campanha,
                             count(*) as visitas, count(distinct (v.dia, v.visitante)) as visitantes
                      from interno.visitas_site v where v.dia between %(de)s and %(ate)s
                      group by 1, 2
                    ), ct as (
                      select {_ORIGEM_CT} as fonte, coalesce(ct.campanha, '') as campanha,
                             count(*) as contatos,
                             count(c.id) filter (where c.estagio = 'cliente') as clientes
                      from interno.contatos ct
                      left join gestao.contas c on c.contato_site_id = ct.id
                      where (ct.criado_em at time zone 'America/Sao_Paulo')::date
                            between %(de)s and %(ate)s
                      group by 1, 2
                    )
                    select coalesce(v.fonte, ct.fonte) as fonte,
                           nullif(coalesce(v.campanha, ct.campanha), '') as campanha,
                           coalesce(v.visitas, 0) as visitas,
                           coalesce(v.visitantes, 0) as visitantes,
                           coalesce(ct.contatos, 0) as contatos,
                           coalesce(ct.clientes, 0) as clientes
                    from v full join ct on ct.fonte = v.fonte and ct.campanha = v.campanha
                    order by visitantes desc, contatos desc limit 50""",
                p,
            ).fetchall()
            serie = conn.execute(
                """select d::date as dia,
                          (select count(distinct visitante) from interno.visitas_site v
                            where v.dia = d::date) as visitantes,
                          (select count(*) from interno.contatos ct
                            where (ct.criado_em at time zone 'America/Sao_Paulo')::date = d::date)
                              as contatos
                   from generate_series(%(de)s::date, %(ate)s::date, interval '1 day') d
                   order by d""",
                p,
            ).fetchall()
            paginas = conn.execute(
                """select pagina, count(*) as visitas from interno.visitas_site
                   where dia between %(de)s and %(ate)s group by pagina
                   order by visitas desc limit 6""",
                p,
            ).fetchall()
            pedidos = conn.execute(
                f"""select ct.id, ct.nome, ct.fazenda, {_ORIGEM_CT} as fonte, ct.campanha,
                           ct.criado_em, c.id as conta_id, c.estagio
                    from interno.contatos ct
                    left join gestao.contas c on c.contato_site_id = ct.id
                    where (ct.criado_em at time zone 'America/Sao_Paulo')::date
                          between %(de)s and %(ate)s
                    order by ct.criado_em desc limit 30""",
                p,
            ).fetchall()
        return {
            **dict(totais or {}),
            "origens": origens,
            "serie": serie,
            "paginas": paginas,
            "pedidos": pedidos,
        }
