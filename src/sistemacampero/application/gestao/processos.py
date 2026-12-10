"""Serrano OS: processos (modelos de trabalho reutilizáveis) e o feed de atividades do time."""

from __future__ import annotations

from collections.abc import Callable
from datetime import date, timedelta
from typing import Any, Protocol
from uuid import UUID

from sistemacampero.application.gestao.colaboradores import RepositorioColaboradores
from sistemacampero.application.gestao.tarefas import ServicoTarefas
from sistemacampero.domain.errors import Invalido, NaoEncontrado
from sistemacampero.domain.gestao.acesso import (
    MODULO_DA_ENTIDADE,
    Colaborador,
    Modulo,
    Nivel,
)
from sistemacampero.domain.gestao.tarefas import Prioridade
from sistemacampero.domain.gestao.tempo import hoje_local


class RepositorioProcessos(Protocol):
    def listar(self, incluir_inativos: bool) -> list[dict[str, Any]]: ...
    def obter(self, modelo_id: UUID) -> dict[str, Any] | None: ...
    def salvar(
        self, modelo_id: UUID | None, campos: dict[str, Any], etapas: list[dict[str, Any]],
        autor_id: UUID,
    ) -> UUID: ...  # fmt: skip
    def vincular_projeto(self, projeto_id: UUID, modelo_id: UUID) -> None: ...
    def atividades(
        self, entidades: list[str], autor_id: UUID | None, entidade: str | None,
        antes_de: int | None, limite: int, leitor_id: UUID | None = None,
    ) -> list[dict[str, Any]]: ...  # fmt: skip


def _texto(v: Any) -> str | None:
    return (v.strip() or None) if isinstance(v, str) else None


class ServicoProcessos:
    def __init__(
        self,
        repo: RepositorioProcessos,
        colaboradores: RepositorioColaboradores,
        tarefas: ServicoTarefas,
        hoje: Callable[[], date] = hoje_local,
    ) -> None:
        self._repo = repo
        self._colaboradores = colaboradores
        self._tarefas = tarefas
        self._hoje = hoje

    # ------------------------------------------------------------------ modelos
    def listar(self, quem: Colaborador, incluir_inativos: bool = False) -> list[dict[str, Any]]:
        quem.exigir(Modulo.PROJETOS, Nivel.LER)
        return self._repo.listar(incluir_inativos)

    def obter(self, quem: Colaborador, modelo_id: UUID) -> dict[str, Any]:
        quem.exigir(Modulo.PROJETOS, Nivel.LER)
        m = self._repo.obter(modelo_id)
        if m is None:
            raise NaoEncontrado("Processo não encontrado.", codigo="OS_PROCESSO_INEXISTENTE")
        return m

    def _validar(
        self, campos: dict[str, Any], etapas: list[dict[str, Any]]
    ) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        nome = _texto(campos.get("nome"))
        if not nome or len(nome) < 2:
            raise Invalido("Dê um nome ao processo.", codigo="OS_NOME")
        if not etapas:
            raise Invalido("O processo precisa de pelo menos uma etapa.", codigo="OS_ETAPAS")
        limpas: list[dict[str, Any]] = []
        for e in etapas:
            titulo = _texto(e.get("titulo"))
            if not titulo or len(titulo) < 2:
                raise Invalido("Toda etapa precisa de um título.", codigo="OS_ETAPA_TITULO")
            resp = e.get("responsavel_id")
            if resp is not None:
                linha = self._colaboradores.obter(resp)
                if linha is None or not linha["ativo"]:
                    raise Invalido(
                        "Responsável não é um colaborador ativo.", codigo="OS_RESPONSAVEL"
                    )
            limpas.append({
                "titulo": titulo,
                "descricao": _texto(e.get("descricao")),
                "responsavel_id": resp,
                "dias_prazo": e.get("dias_prazo"),
                "prioridade": str(Prioridade(e.get("prioridade") or "media")),
                "itens": [i.strip()[:300] for i in (e.get("itens") or []) if i and i.strip()][:50],
            })  # fmt: skip
        return {**campos, "nome": nome, "descricao": _texto(campos.get("descricao"))}, limpas

    def salvar(
        self,
        autor: Colaborador,
        modelo_id: UUID | None,
        campos: dict[str, Any],
        etapas: list[dict[str, Any]],
    ) -> dict[str, Any]:
        autor.exigir(Modulo.PROJETOS, Nivel.EDITAR)
        if modelo_id is not None:
            self.obter(autor, modelo_id)
        cabecalho, limpas = self._validar(campos, etapas)
        novo_id = self._repo.salvar(modelo_id, cabecalho, limpas, autor.id)
        return self.obter(autor, novo_id)

    def iniciar(
        self,
        autor: Colaborador,
        modelo_id: UUID,
        *,
        nome: str | None = None,
        responsavel_id: UUID | None = None,
        conta_id: UUID | None = None,
        inicio: date | None = None,
    ) -> dict[str, Any]:
        """Cria um projeto a partir do modelo: uma tarefa por etapa, já com dono e prazo."""
        autor.exigir(Modulo.PROJETOS, Nivel.EDITAR)
        m = self.obter(autor, modelo_id)
        if not m["ativo"]:
            raise Invalido("Este processo está desativado.", codigo="OS_PROCESSO_INATIVO")
        inicio = inicio or self._hoje()
        dias = [e["dias_prazo"] for e in m["etapas"] if e["dias_prazo"] is not None]
        projeto = self._tarefas.criar_projeto(
            autor,
            {
                "nome": _texto(nome) or m["nome"], "descricao": m["descricao"], "cor": m["cor"],
                "responsavel_id": responsavel_id, "conta_id": conta_id,
                "prazo": inicio + timedelta(days=max(dias)) if dias else None,
            },
        )  # fmt: skip
        self._repo.vincular_projeto(projeto["id"], modelo_id)
        dono = projeto["responsavel_id"]
        for e in m["etapas"]:
            self._tarefas.criar(
                autor,
                {
                    "titulo": e["titulo"], "descricao": e["descricao"],
                    "responsavel_id": e["responsavel_id"] or dono, "projeto_id": projeto["id"],
                    "conta_id": conta_id, "prioridade": e["prioridade"],
                    "prazo": inicio + timedelta(days=e["dias_prazo"])
                    if e["dias_prazo"] is not None else None,
                },
                e["itens"],
            )  # fmt: skip
        return self._tarefas.obter_projeto(autor, projeto["id"])

    # ------------------------------------------------------------------ atividades
    def atividades(
        self,
        quem: Colaborador,
        *,
        autor_id: UUID | None = None,
        entidade: str | None = None,
        antes_de: int | None = None,
        limite: int = 50,
    ) -> list[dict[str, Any]]:
        """O que o time fez, só nos módulos que a pessoa pode ver."""
        visiveis = [e for e, mod in MODULO_DA_ENTIDADE.items() if quem.pode(mod, Nivel.LER)]
        if entidade is not None and entidade not in visiveis:
            return []
        return self._repo.atividades(
            visiveis,
            autor_id,
            entidade,
            antes_de,
            min(max(limite, 1), 100),
            None if quem.admin else quem.id,
        )
