"""Serrano OS · processos (modelos de trabalho do time) e feed de atividades."""

from __future__ import annotations

from datetime import date
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Query, status
from pydantic import BaseModel, Field

from sistemacampero.application.gestao.processos import ServicoProcessos
from sistemacampero.interfaces.api.deps import ColaboradorDep, ContainerDep

router = APIRouter(prefix="/os", tags=["serrano-os"])

CorTxt = Literal["broto", "trigo", "ceu", "rosa", "terra", "violeta"]
PrioridadeTxt = Literal["baixa", "media", "alta", "urgente"]


class EtapaIn(BaseModel):
    titulo: str = Field(min_length=2, max_length=200)
    descricao: str | None = Field(None, max_length=5000)
    responsavel_id: UUID | None = None
    dias_prazo: int | None = Field(None, ge=0, le=365)
    prioridade: PrioridadeTxt = "media"
    itens: list[str] = Field(default_factory=list, max_length=50)


class ModeloIn(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    descricao: str | None = Field(None, max_length=5000)
    cor: CorTxt = "broto"
    ativo: bool = True
    etapas: list[EtapaIn] = Field(min_length=1, max_length=60)


class IniciarIn(BaseModel):
    nome: str | None = Field(None, max_length=120)
    responsavel_id: UUID | None = None
    conta_id: UUID | None = None
    inicio: date | None = None


def _s(c: ContainerDep) -> ServicoProcessos:
    assert c.processos is not None
    return c.processos


def _separar(corpo: ModeloIn) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    dados = corpo.model_dump()
    return {k: v for k, v in dados.items() if k != "etapas"}, dados["etapas"]


@router.get("/processos")
def listar_processos(
    c: ContainerDep, col: ColaboradorDep, inativos: bool = False
) -> list[dict[str, Any]]:
    return _s(c).listar(col, inativos)


@router.post("/processos", status_code=status.HTTP_201_CREATED)
def criar_processo(c: ContainerDep, col: ColaboradorDep, corpo: ModeloIn) -> dict[str, Any]:
    return _s(c).salvar(col, None, *_separar(corpo))


@router.get("/processos/{modelo_id}")
def obter_processo(c: ContainerDep, col: ColaboradorDep, modelo_id: UUID) -> dict[str, Any]:
    return _s(c).obter(col, modelo_id)


@router.put("/processos/{modelo_id}")
def salvar_processo(
    c: ContainerDep, col: ColaboradorDep, modelo_id: UUID, corpo: ModeloIn
) -> dict[str, Any]:
    return _s(c).salvar(col, modelo_id, *_separar(corpo))


@router.post("/processos/{modelo_id}/iniciar", status_code=status.HTTP_201_CREATED)
def iniciar_processo(
    c: ContainerDep, col: ColaboradorDep, modelo_id: UUID, corpo: IniciarIn
) -> dict[str, Any]:
    return _s(c).iniciar(col, modelo_id, **corpo.model_dump())


@router.get("/atividades")
def atividades(
    c: ContainerDep,
    col: ColaboradorDep,
    autor_id: UUID | None = None,
    entidade: str | None = None,
    antes_de: int | None = None,
    limite: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[dict[str, Any]]:
    return _s(c).atividades(
        col, autor_id=autor_id, entidade=entidade, antes_de=antes_de, limite=limite
    )
