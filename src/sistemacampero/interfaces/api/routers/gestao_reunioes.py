"""Serrano OS · reuniões do time (pauta, ata e encaminhamentos)."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Response, status
from pydantic import BaseModel, Field

from sistemacampero.application.gestao.reunioes import ServicoReunioes
from sistemacampero.interfaces.api.deps import ColaboradorDep, ContainerDep

router = APIRouter(prefix="/os", tags=["serrano-os"])


class ReuniaoIn(BaseModel):
    titulo: str = Field(min_length=2, max_length=160)
    inicio: datetime
    duracao_min: int = Field(60, ge=5, le=600)
    local: str | None = Field(None, max_length=300)
    participantes: list[UUID] = Field(default_factory=list, max_length=50)
    pauta: str | None = Field(None, max_length=10000)
    conta_id: UUID | None = None
    projeto_id: UUID | None = None


class ReuniaoPatch(BaseModel):
    titulo: str | None = Field(None, min_length=2, max_length=160)
    inicio: datetime | None = None
    duracao_min: int | None = Field(None, ge=5, le=600)
    local: str | None = Field(None, max_length=300)
    participantes: list[UUID] | None = Field(None, max_length=50)
    pauta: str | None = Field(None, max_length=10000)
    ata: str | None = Field(None, max_length=50000)
    conta_id: UUID | None = None
    projeto_id: UUID | None = None


class EncaminhamentoIn(BaseModel):
    titulo: str = Field(min_length=2, max_length=200)
    responsavel_id: UUID | None = None
    prazo: date | None = None
    prioridade: Literal["baixa", "media", "alta", "urgente"] = "media"


def _s(c: ContainerDep) -> ServicoReunioes:
    assert c.reunioes is not None
    return c.reunioes


@router.get("/reunioes")
def listar_reunioes(
    c: ContainerDep,
    col: ColaboradorDep,
    de: datetime | None = None,
    ate: datetime | None = None,
    minhas: bool = False,
) -> list[dict[str, Any]]:
    return _s(c).listar(col, de=de, ate=ate, minhas=minhas)


@router.post("/reunioes", status_code=status.HTTP_201_CREATED)
def criar_reuniao(c: ContainerDep, col: ColaboradorDep, corpo: ReuniaoIn) -> dict[str, Any]:
    return _s(c).criar(col, corpo.model_dump())


@router.get("/reunioes/{reuniao_id}")
def obter_reuniao(c: ContainerDep, col: ColaboradorDep, reuniao_id: UUID) -> dict[str, Any]:
    return _s(c).obter(col, reuniao_id)


@router.patch("/reunioes/{reuniao_id}")
def atualizar_reuniao(
    c: ContainerDep, col: ColaboradorDep, reuniao_id: UUID, corpo: ReuniaoPatch
) -> dict[str, Any]:
    return _s(c).atualizar(col, reuniao_id, corpo.model_dump(exclude_unset=True))


@router.delete("/reunioes/{reuniao_id}", status_code=status.HTTP_204_NO_CONTENT)
def remover_reuniao(c: ContainerDep, col: ColaboradorDep, reuniao_id: UUID) -> Response:
    _s(c).remover(col, reuniao_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/reunioes/{reuniao_id}/encaminhamentos", status_code=status.HTTP_201_CREATED)
def encaminhar(
    c: ContainerDep, col: ColaboradorDep, reuniao_id: UUID, corpo: EncaminhamentoIn
) -> dict[str, Any]:
    return _s(c).encaminhar(col, reuniao_id, corpo.model_dump())
