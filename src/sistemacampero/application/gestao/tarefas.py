"""Serrano OS: tarefas do time, projetos, checklist, comentários, recorrência e avisos."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, date, datetime
from typing import Any, Protocol
from uuid import UUID

from sistemacampero.application.gestao.colaboradores import (
    RepositorioColaboradores,
    RepositorioHistorico,
)
from sistemacampero.domain.errors import Invalido, NaoEncontrado, Proibido
from sistemacampero.domain.gestao.acesso import Colaborador, Modulo, Nivel
from sistemacampero.domain.gestao.tarefas import (
    ROTULO_STATUS,
    Prioridade,
    Recorrencia,
    StatusProjeto,
    StatusTarefa,
    pode_mexer_na_tarefa,
    pode_ver_tarefa,
    proximo_prazo,
)
from sistemacampero.domain.gestao.tempo import hoje_local


class RepositorioTarefas(Protocol):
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
    ) -> list[dict[str, Any]]: ...
    def obter(self, tarefa_id: UUID) -> dict[str, Any] | None: ...
    def criar(self, campos: dict[str, Any], itens: list[str]) -> UUID: ...
    def atualizar(self, tarefa_id: UUID, campos: dict[str, Any]) -> None: ...
    def remover(self, tarefa_id: UUID) -> None: ...
    def itens(self, tarefa_id: UUID) -> list[dict[str, Any]]: ...
    def obter_item(self, item_id: UUID) -> dict[str, Any] | None: ...
    def criar_item(self, tarefa_id: UUID, texto: str) -> dict[str, Any]: ...
    def atualizar_item(self, item_id: UUID, campos: dict[str, Any]) -> None: ...
    def remover_item(self, item_id: UUID) -> None: ...
    def listar_projetos(self, status: str | None = None) -> list[dict[str, Any]]: ...
    def obter_projeto(self, projeto_id: UUID) -> dict[str, Any] | None: ...
    def criar_projeto(self, campos: dict[str, Any], responsaveis: list[UUID]) -> UUID: ...
    def atualizar_projeto(
        self, projeto_id: UUID, campos: dict[str, Any], responsaveis: list[UUID] | None = None
    ) -> None: ...
    def notificar(
        self, colaborador_id: UUID, tipo: str, texto: str, link: str | None,
        autor_id: UUID | None, chave: str | None = None,
    ) -> bool: ...  # fmt: skip
    def notificacoes(self, colaborador_id: UUID, limite: int) -> list[dict[str, Any]]: ...
    def nao_lidas(self, colaborador_id: UUID) -> int: ...
    def marcar_lidas(self, colaborador_id: UUID, ids: list[int] | None) -> None: ...
    def vencendo(self, hoje: date) -> list[dict[str, Any]]: ...
    def resumo(self, colaborador_id: UUID) -> dict[str, Any]: ...


_ROTULO_CAMPO = {
    "titulo": "título", "descricao": "descrição", "prioridade": "prioridade",
    "responsavel_id": "responsável", "projeto_id": "projeto", "conta_id": "cliente",
    "oportunidade_id": "oportunidade", "prazo": "prazo", "etiquetas": "etiquetas",
    "recorrencia": "recorrência", "nome": "nome", "status": "status", "cor": "cor",
    "responsaveis": "responsáveis",
}  # fmt: skip


def _limpo(campos: dict[str, Any]) -> dict[str, Any]:
    saida: dict[str, Any] = {}
    for k, v in campos.items():
        if isinstance(v, str):
            v = v.strip() or None
        saida[k] = v
    return saida


def _json(valor: Any) -> Any:
    if isinstance(valor, UUID):
        return str(valor)
    if hasattr(valor, "isoformat"):
        return valor.isoformat()
    return valor


def _link(tarefa_id: UUID | str) -> str:
    return f"/tarefas?t={tarefa_id}"


class ServicoTarefas:
    def __init__(
        self,
        repo: RepositorioTarefas,
        colaboradores: RepositorioColaboradores,
        historico: RepositorioHistorico,
        hoje: Callable[[], date] = hoje_local,
    ) -> None:
        self._repo = repo
        self._colaboradores = colaboradores
        self._historico = historico
        self._hoje = hoje

    # ------------------------------------------------------------------ apoio
    def _registrar(
        self, entidade: str, entidade_id: UUID, tipo: str, texto: str,
        dados: dict[str, Any] | None = None, autor: Colaborador | None = None,
    ) -> None:  # fmt: skip
        self._historico.registrar(
            entidade, str(entidade_id), tipo, texto[:5000], dados or {}, autor.id if autor else None
        )

    def _avisar(
        self, para: UUID | None, autor: Colaborador | None, tipo: str, texto: str,
        link: str | None, chave: str | None = None,
    ) -> None:  # fmt: skip
        """Avisa ``para`` (nunca quem fez a ação)."""
        if para is None or (autor is not None and para == autor.id):
            return
        self._repo.notificar(para, tipo, texto, link, autor.id if autor else None, chave)

    def _colaborador_ativo(self, colaborador_id: UUID | None) -> None:
        if colaborador_id is None:
            return
        linha = self._colaboradores.obter(colaborador_id)
        if linha is None or not linha["ativo"]:
            raise Invalido("Responsável não é um colaborador ativo.", codigo="OS_RESPONSAVEL")

    def _tarefa(self, tarefa_id: UUID) -> dict[str, Any]:
        t = self._repo.obter(tarefa_id)
        if t is None:
            raise NaoEncontrado("Tarefa não encontrada.", codigo="OS_TAREFA_INEXISTENTE")
        return t

    def _exigir_mexer(self, quem: Colaborador, t: dict[str, Any]) -> None:
        if not pode_mexer_na_tarefa(quem, t["responsavel_id"], t["criado_por"]):
            raise Proibido(
                "Só quem criou, o responsável ou quem edita projetos mexe nesta tarefa.",
                codigo="OS_SEM_PERMISSAO",
            )

    def _validar_tarefa(self, campos: dict[str, Any]) -> dict[str, Any]:
        limpo = _limpo(campos)
        if "titulo" in limpo and not limpo["titulo"]:
            raise Invalido("Dê um título para a tarefa.", codigo="OS_TITULO")
        for chave, enum in (
            ("status", StatusTarefa), ("prioridade", Prioridade), ("recorrencia", Recorrencia),
        ):  # fmt: skip
            if limpo.get(chave) is not None:
                limpo[chave] = str(enum(limpo[chave]))
        if "etiquetas" in limpo:
            limpo["etiquetas"] = sorted(
                {e.strip().lower() for e in (limpo["etiquetas"] or []) if e and e.strip()}
            )[:10]
        if "responsavel_id" in limpo:
            self._colaborador_ativo(limpo["responsavel_id"])
        if limpo.get("projeto_id") and self._repo.obter_projeto(limpo["projeto_id"]) is None:
            raise Invalido("Projeto não encontrado.", codigo="OS_PROJETO")
        return limpo

    # ------------------------------------------------------------------ tarefas
    def listar(
        self,
        quem: Colaborador,
        *,
        escopo: str = "todas",
        responsavel_id: UUID | None = None,
        projeto_id: UUID | None = None,
        conta_id: UUID | None = None,
        reuniao_id: UUID | None = None,
        abertas: bool | None = None,
        busca: str | None = None,
    ) -> list[dict[str, Any]]:
        """``escopo``: ``minhas`` (sou responsável), ``delegadas`` (criei para outros) ou
        ``todas`` (exige ver projetos)."""
        filtros: dict[str, Any] = {
            "projeto_id": projeto_id, "conta_id": conta_id, "reuniao_id": reuniao_id,
            "abertas": abertas,
            "busca": (busca or "").strip() or None,
        }  # fmt: skip
        if escopo == "minhas":
            filtros["responsavel_id"] = quem.id
        elif escopo == "delegadas":
            filtros["criado_por"] = quem.id
        else:
            quem.exigir(Modulo.PROJETOS, Nivel.LER)
            filtros["responsavel_id"] = responsavel_id
        itens = self._repo.listar(**filtros)
        if escopo == "delegadas":
            itens = [t for t in itens if t["responsavel_id"] != quem.id]
        return itens

    def obter(self, quem: Colaborador, tarefa_id: UUID) -> dict[str, Any]:
        t = self._tarefa(tarefa_id)
        if not pode_ver_tarefa(quem, t["responsavel_id"], t["criado_por"]):
            raise Proibido("Você não tem acesso a esta tarefa.", codigo="OS_SEM_PERMISSAO")
        return {
            **t,
            "itens": self._repo.itens(tarefa_id),
            "pode_editar": pode_mexer_na_tarefa(quem, t["responsavel_id"], t["criado_por"]),
        }

    def criar(
        self, autor: Colaborador, campos: dict[str, Any], itens: list[str] | None = None
    ) -> dict[str, Any]:
        """Qualquer colaborador cria tarefa (para si ou para alguém do time)."""
        limpo = self._validar_tarefa(campos)
        if not limpo.get("titulo"):
            raise Invalido("Dê um título para a tarefa.", codigo="OS_TITULO")
        limpo.setdefault("status", str(StatusTarefa.A_FAZER))
        if limpo.get("responsavel_id") is None and "responsavel_id" not in campos:
            limpo["responsavel_id"] = autor.id
        if not StatusTarefa(limpo["status"]).aberta:
            limpo["concluida_em"] = datetime.now(UTC)
        lista = [i.strip()[:300] for i in (itens or []) if i and i.strip()]
        tarefa_id = self._repo.criar({**limpo, "criado_por": autor.id}, lista)
        t = self._tarefa(tarefa_id)
        para = (
            f" para {t['responsavel_nome']}" if t["responsavel_id"] not in (None, autor.id) else ""
        )
        self._registrar(
            "tarefa", tarefa_id, "mudanca", f"{autor.nome} criou a tarefa{para}.", {}, autor
        )
        self._avisar(
            t["responsavel_id"], autor, "tarefa_atribuida",
            f"{autor.nome} criou uma tarefa para você: {t['titulo']}", _link(tarefa_id),
        )  # fmt: skip
        if t["projeto_id"]:
            self._registrar(
                "projeto", t["projeto_id"], "mudanca",
                f"{autor.nome} adicionou a tarefa “{t['titulo']}”.", {}, autor,
            )  # fmt: skip
        return self.obter(autor, tarefa_id)

    def atualizar(
        self, autor: Colaborador, tarefa_id: UUID, campos: dict[str, Any]
    ) -> dict[str, Any]:
        antes = self._tarefa(tarefa_id)
        self._exigir_mexer(autor, antes)
        limpo = self._validar_tarefa(campos)
        mudou = {k: [_json(antes.get(k)), _json(v)] for k, v in limpo.items() if antes.get(k) != v}
        if not mudou:
            return self.obter(autor, tarefa_id)
        status_antes = StatusTarefa(antes["status"])
        status = StatusTarefa(limpo.get("status") or status_antes)
        if status != status_antes:
            limpo["concluida_em"] = None if status.aberta else datetime.now(UTC)
        self._repo.atualizar(
            tarefa_id, {k: limpo[k] for k in [*mudou, "concluida_em"] if k in limpo}
        )
        depois = self._tarefa(tarefa_id)

        if status != status_antes:
            texto = (
                f"{autor.nome} mudou de {ROTULO_STATUS[status_antes]} para {ROTULO_STATUS[status]}."
            )
        else:
            texto = f"{autor.nome} alterou {', '.join(_ROTULO_CAMPO.get(k, k) for k in mudou)}."
        self._registrar("tarefa", tarefa_id, "mudanca", texto, mudou, autor)

        link = _link(tarefa_id)
        if "responsavel_id" in mudou and depois["responsavel_id"]:
            self._avisar(
                depois["responsavel_id"], autor, "tarefa_atribuida",
                f"{autor.nome} passou uma tarefa para você: {depois['titulo']}", link,
            )  # fmt: skip
        if status != status_antes and status in (StatusTarefa.FEITO, StatusTarefa.REVISAO):
            verbo = "concluiu" if status is StatusTarefa.FEITO else "mandou para revisão"
            self._avisar(
                depois["criado_por"], autor, "tarefa_" + str(status),
                f"{autor.nome} {verbo}: {depois['titulo']}", link,
            )  # fmt: skip
        elif "prazo" in mudou or "prioridade" in mudou:
            campos_txt = " e ".join(_ROTULO_CAMPO[k] for k in mudou if k in ("prazo", "prioridade"))
            self._avisar(
                depois["responsavel_id"], autor, "tarefa_alterada",
                f"{autor.nome} alterou {campos_txt} de: {depois['titulo']}", link,
            )  # fmt: skip
        if status is StatusTarefa.FEITO and status_antes is not StatusTarefa.FEITO:
            self._repetir(autor, depois)
        return self.obter(autor, tarefa_id)

    def _repetir(self, autor: Colaborador, t: dict[str, Any]) -> None:
        """Tarefa recorrente concluída: nasce a próxima, com o checklist zerado."""
        if not t["recorrencia"]:
            return
        prazo = proximo_prazo(Recorrencia(t["recorrencia"]), t["prazo"], self._hoje())
        campos = {
            k: t[k]
            for k in (
                "titulo", "descricao", "prioridade", "responsavel_id", "projeto_id", "conta_id",
                "oportunidade_id", "etiquetas", "recorrencia",
            )
        }  # fmt: skip
        nova = self._repo.criar(
            {**campos, "prazo": prazo, "origem_id": t["origem_id"] or t["id"],
             "criado_por": t["criado_por"]},
            [i["texto"] for i in self._repo.itens(t["id"])],
        )  # fmt: skip
        self._registrar(
            "tarefa", nova, "sistema",
            f"Criada automaticamente (tarefa recorrente) para {prazo.strftime('%d/%m/%Y')}.",
            {}, autor,
        )  # fmt: skip
        self._registrar(
            "tarefa", t["id"], "sistema",
            f"Próxima ocorrência criada para {prazo.strftime('%d/%m/%Y')}.", {"proxima": str(nova)},
            autor,
        )  # fmt: skip

    def remover(self, autor: Colaborador, tarefa_id: UUID) -> None:
        t = self._tarefa(tarefa_id)
        if not (autor.pode(Modulo.PROJETOS, Nivel.EDITAR) or t["criado_por"] == autor.id):
            raise Proibido("Só quem criou a tarefa pode excluí-la.", codigo="OS_SEM_PERMISSAO")
        self._repo.remover(tarefa_id)
        if t["projeto_id"]:
            self._registrar(
                "projeto", t["projeto_id"], "mudanca",
                f"{autor.nome} excluiu a tarefa “{t['titulo']}”.", {}, autor,
            )  # fmt: skip

    def comentar(
        self,
        autor: Colaborador,
        tarefa_id: UUID,
        texto: str,
        mencionados: list[UUID] | None = None,
    ) -> dict[str, Any]:
        """Avisa quem criou e o responsável; quem foi @mencionado recebe aviso próprio."""
        t = self._tarefa(tarefa_id)
        if not pode_ver_tarefa(autor, t["responsavel_id"], t["criado_por"]):
            raise Proibido("Você não tem acesso a esta tarefa.", codigo="OS_SEM_PERMISSAO")
        texto = texto.strip()
        if not texto:
            raise Invalido("Escreva o comentário.", codigo="OS_TEXTO")
        marcados: set[UUID] = set()
        for pessoa in mencionados or []:
            linha = self._colaboradores.obter(pessoa)
            if linha is not None and linha["ativo"]:
                marcados.add(pessoa)
        registro = self._historico.registrar(
            "tarefa", str(tarefa_id), "nota", texto[:5000],
            {"mencionados": sorted(str(m) for m in marcados)} if marcados else {}, autor.id,
        )  # fmt: skip
        resumo = texto if len(texto) <= 120 else texto[:117] + "…"
        link = _link(tarefa_id)
        for para in marcados:
            self._avisar(
                para, autor, "mencao",
                f"{autor.nome} mencionou você em “{t['titulo']}”: {resumo}", link,
            )  # fmt: skip
        for para in {t["responsavel_id"], t["criado_por"]} - marcados:
            self._avisar(
                para, autor, "tarefa_comentario",
                f"{autor.nome} comentou em “{t['titulo']}”: {resumo}", link,
            )  # fmt: skip
        return registro

    # ------------------------------------------------------------------ checklist
    def _tarefa_do_item(self, autor: Colaborador, item_id: UUID) -> dict[str, Any]:
        item = self._repo.obter_item(item_id)
        if item is None:
            raise NaoEncontrado("Item não encontrado.", codigo="OS_ITEM_INEXISTENTE")
        self._exigir_mexer(autor, self._tarefa(item["tarefa_id"]))
        return item

    def criar_item(self, autor: Colaborador, tarefa_id: UUID, texto: str) -> dict[str, Any]:
        self._exigir_mexer(autor, self._tarefa(tarefa_id))
        texto = texto.strip()
        if not texto:
            raise Invalido("Escreva o item.", codigo="OS_TEXTO")
        return self._repo.criar_item(tarefa_id, texto[:300])

    def atualizar_item(
        self, autor: Colaborador, item_id: UUID, campos: dict[str, Any]
    ) -> dict[str, Any]:
        item = self._tarefa_do_item(autor, item_id)
        self._repo.atualizar_item(item_id, _limpo(campos))
        return {**item, **campos}

    def remover_item(self, autor: Colaborador, item_id: UUID) -> None:
        self._tarefa_do_item(autor, item_id)
        self._repo.remover_item(item_id)

    # ------------------------------------------------------------------ projetos
    def listar_projetos(self, quem: Colaborador, status: str | None) -> list[dict[str, Any]]:
        if not quem.pode(Modulo.PROJETOS, Nivel.LER):
            return []
        return self._repo.listar_projetos(str(StatusProjeto(status)) if status else None)

    def _projeto(self, projeto_id: UUID) -> dict[str, Any]:
        p = self._repo.obter_projeto(projeto_id)
        if p is None:
            raise NaoEncontrado("Projeto não encontrado.", codigo="OS_PROJETO_INEXISTENTE")
        return p

    def obter_projeto(self, quem: Colaborador, projeto_id: UUID) -> dict[str, Any]:
        quem.exigir(Modulo.PROJETOS, Nivel.LER)
        return {**self._projeto(projeto_id), "tarefas": self._repo.listar(projeto_id=projeto_id)}

    def criar_projeto(self, autor: Colaborador, campos: dict[str, Any]) -> dict[str, Any]:
        autor.exigir(Modulo.PROJETOS, Nivel.EDITAR)
        limpo = _limpo(campos)
        if not limpo.get("nome"):
            raise Invalido("Dê um nome ao projeto.", codigo="OS_NOME")
        responsaveis = self._responsaveis_pedidos(limpo) or [autor.id]
        for ident in responsaveis:
            self._colaborador_ativo(ident)
        limpo["responsavel_id"] = responsaveis[0]
        projeto_id = self._repo.criar_projeto({**limpo, "criado_por": autor.id}, responsaveis)
        self._registrar(
            "projeto", projeto_id, "mudanca", f"{autor.nome} criou o projeto.", {}, autor
        )
        self._avisar_responsaveis(responsaveis, autor, projeto_id, limpo["nome"])
        return self._projeto(projeto_id)

    @staticmethod
    def _responsaveis_pedidos(limpo: dict[str, Any]) -> list[UUID] | None:
        """Tira ``responsaveis_ids`` dos campos (sem repetir, na ordem). Quem manda só o
        ``responsavel_id`` (uma pessoa) continua funcionando. None = não pediu para mudar."""
        ids = limpo.pop("responsaveis_ids", None)
        if ids is not None:
            return list(dict.fromkeys(ids))
        if "responsavel_id" in limpo:
            return [limpo["responsavel_id"]] if limpo["responsavel_id"] else []
        return None

    def _avisar_responsaveis(
        self, ids: list[UUID], autor: Colaborador, projeto_id: UUID, nome: str
    ) -> None:
        for ident in ids:
            self._avisar(
                ident, autor, "projeto_atribuido",
                f"{autor.nome} colocou você como responsável pelo projeto {nome}",
                f"/projetos/{projeto_id}",
            )  # fmt: skip

    def atualizar_projeto(
        self, autor: Colaborador, projeto_id: UUID, campos: dict[str, Any]
    ) -> dict[str, Any]:
        autor.exigir(Modulo.PROJETOS, Nivel.EDITAR)
        antes = self._projeto(projeto_id)
        limpo = _limpo(campos)
        if "status" in limpo and limpo["status"]:
            limpo["status"] = str(StatusProjeto(limpo["status"]))
        atuais = [UUID(r["id"]) for r in antes["responsaveis"]]
        pedidos = self._responsaveis_pedidos(limpo)
        novos: list[UUID] = []
        if pedidos is not None:
            # Quem já estava pode ter sido desativado: só confere quem entra agora.
            novos = [i for i in pedidos if i not in atuais]
            for ident in novos:
                self._colaborador_ativo(ident)
            limpo["responsavel_id"] = pedidos[0] if pedidos else None
        mudou = {k: [_json(antes.get(k)), _json(v)] for k, v in limpo.items() if antes.get(k) != v}
        trocou = pedidos is not None and pedidos != atuais
        if not mudou and not trocou:
            return antes
        gravar = {k: limpo[k] for k in mudou}
        if trocou:
            gravar["responsavel_id"] = limpo["responsavel_id"]
        self._repo.atualizar_projeto(projeto_id, gravar, pedidos if trocou else None)
        depois = self._projeto(projeto_id)
        mudou.pop("responsavel_id", None)
        if trocou:
            mudou["responsaveis"] = [
                [r["nome"] for r in antes["responsaveis"]],
                [r["nome"] for r in depois["responsaveis"]],
            ]
        self._registrar(
            "projeto", projeto_id, "mudanca",
            f"{autor.nome} alterou {', '.join(_ROTULO_CAMPO.get(k, k) for k in mudou)}.",
            mudou, autor,
        )  # fmt: skip
        self._avisar_responsaveis(novos, autor, projeto_id, depois["nome"])
        return depois

    # ------------------------------------------------------------------ avisos
    def notificacoes(self, quem: Colaborador, limite: int = 30) -> dict[str, Any]:
        return {
            "nao_lidas": self._repo.nao_lidas(quem.id),
            "itens": self._repo.notificacoes(quem.id, limite),
        }

    def marcar_lidas(self, quem: Colaborador, ids: list[int] | None) -> None:
        self._repo.marcar_lidas(quem.id, ids)

    def avisar_prazos(self) -> int:
        """Worker: avisa uma vez por dia quem tem tarefa vencendo hoje ou atrasada."""
        hoje = self._hoje()
        enviados = 0
        for t in self._repo.vencendo(hoje):
            atrasada = t["prazo"] < hoje
            texto = (
                f"Tarefa atrasada desde {t['prazo'].strftime('%d/%m')}: {t['titulo']}"
                if atrasada
                else f"Vence hoje: {t['titulo']}"
            )
            if self._repo.notificar(
                t["responsavel_id"], "tarefa_prazo", texto, _link(t["id"]), None,
                f"prazo:{t['id']}:{hoje.isoformat()}",
            ):  # fmt: skip
                enviados += 1
        return enviados

    def resumo(self, quem: Colaborador) -> dict[str, Any]:
        r = self._repo.resumo(quem.id)
        if not quem.pode(Modulo.PROJETOS, Nivel.LER):
            r = {k: v for k, v in r.items() if k.startswith(("minhas", "delegadas"))}
        return r
