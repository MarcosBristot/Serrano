"""Serrano OS: reuniões do time com pauta, ata e encaminhamentos (que viram tarefas)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Protocol
from uuid import UUID

from sistemacampero.application.gestao.colaboradores import (
    RepositorioColaboradores,
    RepositorioHistorico,
)
from sistemacampero.application.gestao.tarefas import RepositorioTarefas, ServicoTarefas
from sistemacampero.domain.errors import Invalido, NaoEncontrado, Proibido
from sistemacampero.domain.gestao.acesso import Colaborador, Modulo, Nivel
from sistemacampero.domain.gestao.tempo import no_fuso


class RepositorioReunioes(Protocol):
    def listar(
        self, de: datetime | None, ate: datetime | None, participante: UUID | None
    ) -> list[dict[str, Any]]: ...
    def obter(self, reuniao_id: UUID) -> dict[str, Any] | None: ...
    def criar(self, campos: dict[str, Any]) -> UUID: ...
    def atualizar(self, reuniao_id: UUID, campos: dict[str, Any]) -> None: ...
    def remover(self, reuniao_id: UUID) -> None: ...


def _quando(inicio: datetime) -> str:
    return no_fuso(inicio).strftime("%d/%m às %H:%M")


class ServicoReunioes:
    def __init__(
        self,
        repo: RepositorioReunioes,
        colaboradores: RepositorioColaboradores,
        historico: RepositorioHistorico,
        tarefas: ServicoTarefas,
        repo_tarefas: RepositorioTarefas,
    ) -> None:
        self._repo = repo
        self._colaboradores = colaboradores
        self._historico = historico
        self._tarefas = tarefas
        self._repo_tarefas = repo_tarefas

    def _reuniao(self, reuniao_id: UUID) -> dict[str, Any]:
        r = self._repo.obter(reuniao_id)
        if r is None:
            raise NaoEncontrado("Reunião não encontrada.", codigo="OS_REUNIAO_INEXISTENTE")
        return r

    def _pode_editar(self, quem: Colaborador, r: dict[str, Any]) -> bool:
        return (
            quem.pode(Modulo.PROJETOS, Nivel.EDITAR)
            or r["criado_por"] == quem.id
            or quem.id in r["participantes"]
        )

    def _validar(self, campos: dict[str, Any]) -> dict[str, Any]:
        limpo: dict[str, Any] = {
            k: (v.strip() or None) if isinstance(v, str) else v for k, v in campos.items()
        }
        if "titulo" in limpo and (not limpo["titulo"] or len(limpo["titulo"]) < 2):
            raise Invalido("Dê um título para a reunião.", codigo="OS_TITULO")
        if "participantes" in limpo:
            ids: list[UUID] = []
            for p in limpo["participantes"] or []:
                linha = self._colaboradores.obter(p)
                if linha is None or not linha["ativo"]:
                    raise Invalido(
                        "Participante não é um colaborador ativo.", codigo="OS_RESPONSAVEL"
                    )
                if p not in ids:
                    ids.append(p)
            limpo["participantes"] = ids
        return limpo

    def listar(
        self, quem: Colaborador, *, de: datetime | None = None, ate: datetime | None = None,
        minhas: bool = False,
    ) -> list[dict[str, Any]]:  # fmt: skip
        return self._repo.listar(de, ate, quem.id if minhas else None)

    def obter(self, quem: Colaborador, reuniao_id: UUID) -> dict[str, Any]:
        r = self._reuniao(reuniao_id)
        return {
            **r,
            "tarefas": self._repo_tarefas.listar(reuniao_id=reuniao_id, concluidas_dias=3650),
            "pode_editar": self._pode_editar(quem, r),
        }

    def criar(self, autor: Colaborador, campos: dict[str, Any]) -> dict[str, Any]:
        limpo = self._validar(campos)
        participantes = list(limpo.get("participantes") or [])
        if autor.id not in participantes:
            participantes.insert(0, autor.id)
        limpo["participantes"] = participantes
        reuniao_id = self._repo.criar({**limpo, "criado_por": autor.id})
        r = self._reuniao(reuniao_id)
        self._historico.registrar(
            "reuniao", str(reuniao_id), "mudanca", f"{autor.nome} marcou a reunião.", {}, autor.id
        )
        for p in participantes:
            if p != autor.id:
                self._repo_tarefas.notificar(
                    p, "reuniao",
                    f"{autor.nome} chamou você para “{r['titulo']}” em {_quando(r['inicio'])}",
                    f"/reunioes/{reuniao_id}", autor.id,
                )  # fmt: skip
        return self.obter(autor, reuniao_id)

    def atualizar(
        self, autor: Colaborador, reuniao_id: UUID, campos: dict[str, Any]
    ) -> dict[str, Any]:
        antes = self._reuniao(reuniao_id)
        if not self._pode_editar(autor, antes):
            raise Proibido("Só participantes editam a reunião.", codigo="OS_SEM_PERMISSAO")
        limpo = self._validar(campos)
        mudou = [k for k, v in limpo.items() if antes.get(k) != v]
        if not mudou:
            return self.obter(autor, reuniao_id)
        self._repo.atualizar(reuniao_id, {k: limpo[k] for k in mudou})
        r = self._reuniao(reuniao_id)
        if "ata" in mudou:
            texto = f"{autor.nome} {'registrou' if not antes['ata'] else 'atualizou'} a ata."
        else:
            texto = f"{autor.nome} alterou a reunião."
        self._historico.registrar("reuniao", str(reuniao_id), "mudanca", texto, {}, autor.id)
        novos = set(r["participantes"]) - set(antes["participantes"])
        avisar = novos if "inicio" not in mudou else set(r["participantes"])
        for p in avisar - {autor.id}:
            msg = (
                f"{autor.nome} chamou você para “{r['titulo']}” em {_quando(r['inicio'])}"
                if p in novos
                else f"“{r['titulo']}” mudou para {_quando(r['inicio'])}"
            )
            self._repo_tarefas.notificar(p, "reuniao", msg, f"/reunioes/{reuniao_id}", autor.id)
        return self.obter(autor, reuniao_id)

    def remover(self, autor: Colaborador, reuniao_id: UUID) -> None:
        r = self._reuniao(reuniao_id)
        if not (autor.pode(Modulo.PROJETOS, Nivel.EDITAR) or r["criado_por"] == autor.id):
            raise Proibido("Só quem marcou pode excluir a reunião.", codigo="OS_SEM_PERMISSAO")
        self._repo.remover(reuniao_id)

    def encaminhar(
        self, autor: Colaborador, reuniao_id: UUID, campos: dict[str, Any]
    ) -> dict[str, Any]:
        """Decisão da reunião vira tarefa de alguém, ligada à reunião."""
        r = self._reuniao(reuniao_id)
        if not self._pode_editar(autor, r):
            raise Proibido("Só participantes registram encaminhamentos.", codigo="OS_SEM_PERMISSAO")
        return self._tarefas.criar(
            autor,
            {
                **campos, "reuniao_id": reuniao_id,
                "conta_id": campos.get("conta_id") or r["conta_id"],
                "projeto_id": campos.get("projeto_id") or r["projeto_id"],
            },
        )  # fmt: skip
