"""Serrano OS · assinaturas: contrato comercial de cada cliente e receita recorrente."""

from __future__ import annotations

from datetime import date
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Query, status
from pydantic import BaseModel, Field

from sistemacampero.application.gestao.assinaturas import ServicoAssinaturas
from sistemacampero.interfaces.api.deps import ColaboradorDep, ContainerDep

router = APIRouter(prefix="/os", tags=["serrano-os"])

CicloTxt = Literal["mensal", "trimestral", "semestral", "anual"]
StatusTxt = Literal["teste", "ativa", "pausada", "cancelada"]
FormaTxt = Literal["pix", "boleto", "cartao", "transferencia", "dinheiro", "debito", "outro"]


class AssinaturaIn(BaseModel):
    conta_id: UUID
    plano: str = Field(min_length=2, max_length=80)
    valor_centavos: int = Field(ge=0, le=10**12)
    ciclo: CicloTxt = "mensal"
    status: Literal["teste", "ativa", "pausada"] = "ativa"
    inicio: date
    proxima_cobranca: date | None = None
    fim: date | None = None
    maquinas: int | None = Field(None, ge=0, le=100000)
    forma: FormaTxt | None = None
    responsavel_id: UUID | None = None
    observacao: str | None = Field(None, max_length=2000)


class AssinaturaPatch(BaseModel):
    plano: str | None = Field(None, min_length=2, max_length=80)
    valor_centavos: int | None = Field(None, ge=0, le=10**12)
    ciclo: CicloTxt | None = None
    status: StatusTxt | None = None
    inicio: date | None = None
    proxima_cobranca: date | None = None
    fim: date | None = None
    maquinas: int | None = Field(None, ge=0, le=100000)
    forma: FormaTxt | None = None
    responsavel_id: UUID | None = None
    observacao: str | None = Field(None, max_length=2000)
    motivo_cancelamento: str | None = Field(None, max_length=500)


def _s(c: ContainerDep) -> ServicoAssinaturas:
    assert c.assinaturas is not None
    return c.assinaturas


@router.get("/assinaturas")
def listar(
    c: ContainerDep,
    col: ColaboradorDep,
    status_: Annotated[StatusTxt | Literal["em_atraso"] | None, Query(alias="status")] = None,
    conta_id: UUID | None = None,
    busca: str | None = None,
) -> list[dict[str, Any]]:
    return _s(c).listar(col, status=status_, conta_id=conta_id, busca=busca)


@router.get("/assinaturas/resumo")
def resumo(c: ContainerDep, col: ColaboradorDep) -> dict[str, Any]:
    return _s(c).resumo(col)


@router.post("/assinaturas", status_code=status.HTTP_201_CREATED)
def criar(c: ContainerDep, col: ColaboradorDep, corpo: AssinaturaIn) -> dict[str, Any]:
    return _s(c).criar(col, corpo.model_dump())


@router.get("/assinaturas/{assinatura_id}")
def obter(c: ContainerDep, col: ColaboradorDep, assinatura_id: UUID) -> dict[str, Any]:
    return _s(c).obter(col, assinatura_id)


@router.patch("/assinaturas/{assinatura_id}")
def atualizar(
    c: ContainerDep, col: ColaboradorDep, assinatura_id: UUID, corpo: AssinaturaPatch
) -> dict[str, Any]:
    return _s(c).atualizar(col, assinatura_id, corpo.model_dump(exclude_unset=True))
