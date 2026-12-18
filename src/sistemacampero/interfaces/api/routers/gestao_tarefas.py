"""Serrano OS · time: tarefas, checklist, comentários, projetos e avisos."""

from __future__ import annotations

from datetime import date
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Query, Response, status
from pydantic import BaseModel, Field

from sistemacampero.application.gestao.tarefas import ServicoTarefas
from sistemacampero.interfaces.api.deps import ColaboradorDep, ContainerDep

router = APIRouter(prefix="/os", tags=["serrano-os"])

StatusTxt = Literal["a_fazer", "fazendo", "revisao", "feito", "cancelada"]
PrioridadeTxt = Literal["baixa", "media", "alta", "urgente"]
RecorrenciaTxt = Literal["diaria", "semanal", "quinzenal", "mensal"]
StatusProjetoTxt = Literal["ativo", "pausado", "concluido", "arquivado"]
CorTxt = Literal["broto", "trigo", "ceu", "rosa", "terra", "violeta"]


class TarefaIn(BaseModel):
    titulo: str = Field(min_length=2, max_length=200)
    descricao: str | None = Field(None, max_length=10000)
    status: StatusTxt = "a_fazer"
    prioridade: PrioridadeTxt = "media"
    responsavel_id: UUID | None = None
    projeto_id: UUID | None = None
    conta_id: UUID | None = None
    oportunidade_id: UUID | None = None
    prazo: date | None = None
    etiquetas: list[str] = Field(default_factory=list, max_length=10)
    recorrencia: RecorrenciaTxt | None = None
    itens: list[str] = Field(default_factory=list, max_length=50)


class TarefaPatch(BaseModel):
    titulo: str | None = Field(None, min_length=2, max_length=200)
    descricao: str | None = Field(None, max_length=10000)
    status: StatusTxt | None = None
    prioridade: PrioridadeTxt | None = None
    responsavel_id: UUID | None = None
    projeto_id: UUID | None = None
    conta_id: UUID | None = None
    oportunidade_id: UUID | None = None
    prazo: date | None = None
    etiquetas: list[str] | None = Field(None, max_length=10)
    recorrencia: RecorrenciaTxt | None = None


class TextoIn(BaseModel):
    texto: str = Field(min_length=1, max_length=5000)


class ComentarioIn(TextoIn):
    mencionados: list[UUID] = Field(default_factory=list, max_length=20)


class ItemPatch(BaseModel):
    texto: str | None = Field(None, min_length=1, max_length=300)
    feito: bool | None = None


class ProjetoIn(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    descricao: str | None = Field(None, max_length=5000)
    cor: CorTxt = "broto"
    responsavel_id: UUID | None = None
    responsaveis_ids: list[UUID] | None = Field(None, min_length=1, max_length=20)
    conta_id: UUID | None = None
    prazo: date | None = None


class ProjetoPatch(BaseModel):
    nome: str | None = Field(None, min_length=2, max_length=120)
    descricao: str | None = Field(None, max_length=5000)
    status: StatusProjetoTxt | None = None
    cor: CorTxt | None = None
    responsavel_id: UUID | None = None
    responsaveis_ids: list[UUID] | None = Field(None, min_length=1, max_length=20)
    conta_id: UUID | None = None
    prazo: date | None = None


class LidasIn(BaseModel):
    ids: list[int] | None = None  # None = todas


def _s(c: ContainerDep) -> ServicoTarefas:
    assert c.tarefas is not None
    return c.tarefas


# ------------------------------------------------------------------ tarefas
@router.get("/tarefas")
def listar_tarefas(
    c: ContainerDep,
    col: ColaboradorDep,
    escopo: Literal["minhas", "delegadas", "todas"] = "minhas",
    responsavel_id: UUID | None = None,
    projeto_id: UUID | None = None,
    conta_id: UUID | None = None,
    reuniao_id: UUID | None = None,
    abertas: bool | None = None,
    busca: str | None = None,
) -> list[dict[str, Any]]:
    return _s(c).listar(
        col, escopo=escopo, responsavel_id=responsavel_id, projeto_id=projeto_id,
        conta_id=conta_id, reuniao_id=reuniao_id, abertas=abertas, busca=busca,
    )  # fmt: skip


@router.post("/tarefas", status_code=status.HTTP_201_CREATED)
def criar_tarefa(c: ContainerDep, col: ColaboradorDep, corpo: TarefaIn) -> dict[str, Any]:
    campos = corpo.model_dump(exclude={"itens"}, exclude_unset=True)
    campos.setdefault("titulo", corpo.titulo)
    return _s(c).criar(col, campos, corpo.itens)


@router.get("/tarefas/{tarefa_id}")
def obter_tarefa(c: ContainerDep, col: ColaboradorDep, tarefa_id: UUID) -> dict[str, Any]:
    return _s(c).obter(col, tarefa_id)


@router.patch("/tarefas/{tarefa_id}")
def atualizar_tarefa(
    c: ContainerDep, col: ColaboradorDep, tarefa_id: UUID, corpo: TarefaPatch
) -> dict[str, Any]:
    return _s(c).atualizar(col, tarefa_id, corpo.model_dump(exclude_unset=True))


@router.delete("/tarefas/{tarefa_id}", status_code=status.HTTP_204_NO_CONTENT)
def remover_tarefa(c: ContainerDep, col: ColaboradorDep, tarefa_id: UUID) -> Response:
    _s(c).remover(col, tarefa_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/tarefas/{tarefa_id}/comentarios", status_code=status.HTTP_201_CREATED)
def comentar(
    c: ContainerDep, col: ColaboradorDep, tarefa_id: UUID, corpo: ComentarioIn
) -> dict[str, Any]:
    return _s(c).comentar(col, tarefa_id, corpo.texto, corpo.mencionados)


@router.post("/tarefas/{tarefa_id}/itens", status_code=status.HTTP_201_CREATED)
def criar_item(
    c: ContainerDep, col: ColaboradorDep, tarefa_id: UUID, corpo: TextoIn
) -> dict[str, Any]:
    return _s(c).criar_item(col, tarefa_id, corpo.texto)


@router.patch("/itens/{item_id}")
def atualizar_item(
    c: ContainerDep, col: ColaboradorDep, item_id: UUID, corpo: ItemPatch
) -> dict[str, Any]:
    return _s(c).atualizar_item(col, item_id, corpo.model_dump(exclude_unset=True))


@router.delete("/itens/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def remover_item(c: ContainerDep, col: ColaboradorDep, item_id: UUID) -> Response:
    _s(c).remover_item(col, item_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------ projetos
@router.get("/projetos")
def listar_projetos(
    c: ContainerDep,
    col: ColaboradorDep,
    status_: StatusProjetoTxt | None = Query(None, alias="status"),
) -> list[dict[str, Any]]:
    return _s(c).listar_projetos(col, status_)


@router.post("/projetos", status_code=status.HTTP_201_CREATED)
def criar_projeto(c: ContainerDep, col: ColaboradorDep, corpo: ProjetoIn) -> dict[str, Any]:
    return _s(c).criar_projeto(col, corpo.model_dump())


@router.get("/projetos/{projeto_id}")
def obter_projeto(c: ContainerDep, col: ColaboradorDep, projeto_id: UUID) -> dict[str, Any]:
    return _s(c).obter_projeto(col, projeto_id)


@router.patch("/projetos/{projeto_id}")
def atualizar_projeto(
    c: ContainerDep, col: ColaboradorDep, projeto_id: UUID, corpo: ProjetoPatch
) -> dict[str, Any]:
    return _s(c).atualizar_projeto(col, projeto_id, corpo.model_dump(exclude_unset=True))


# ------------------------------------------------------------------ avisos e resumo
@router.get("/notificacoes")
def notificacoes(
    c: ContainerDep, col: ColaboradorDep, limite: Annotated[int, Query(ge=1, le=100)] = 30
) -> dict[str, Any]:
    return _s(c).notificacoes(col, limite)


@router.post("/notificacoes/lidas", status_code=status.HTTP_204_NO_CONTENT)
def marcar_lidas(c: ContainerDep, col: ColaboradorDep, corpo: LidasIn) -> Response:
    _s(c).marcar_lidas(col, corpo.ids)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/tarefas-resumo")
def resumo_tarefas(c: ContainerDep, col: ColaboradorDep) -> dict[str, Any]:
    return _s(c).resumo(col)
