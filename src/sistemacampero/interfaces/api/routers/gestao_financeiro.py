"""Serrano OS · financeiro: contas a pagar e a receber."""

from __future__ import annotations

from datetime import date
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Query, Response, status
from pydantic import BaseModel, Field

from sistemacampero.application.gestao.financeiro import ServicoFinanceiro
from sistemacampero.interfaces.api.deps import ColaboradorDep, ContainerDep

router = APIRouter(prefix="/os", tags=["serrano-os"])

TipoTxt = Literal["receita", "despesa"]
StatusTxt = Literal["pendente", "pago", "cancelado"]
FormaTxt = Literal["pix", "boleto", "cartao", "transferencia", "dinheiro", "debito", "outro"]
RecorrenciaTxt = Literal["mensal", "trimestral", "anual"]


class LancamentoIn(BaseModel):
    tipo: TipoTxt
    descricao: str = Field(min_length=2, max_length=200)
    valor_centavos: int = Field(gt=0, le=10**12)
    vencimento: date
    pago_em: date | None = None
    categoria_id: UUID | None = None
    conta_id: UUID | None = None
    forma: FormaTxt | None = None
    recorrencia: RecorrenciaTxt | None = None
    observacao: str | None = Field(None, max_length=2000)


class LancamentoPatch(BaseModel):
    descricao: str | None = Field(None, min_length=2, max_length=200)
    valor_centavos: int | None = Field(None, gt=0, le=10**12)
    vencimento: date | None = None
    status: StatusTxt | None = None
    pago_em: date | None = None
    categoria_id: UUID | None = None
    conta_id: UUID | None = None
    forma: FormaTxt | None = None
    recorrencia: RecorrenciaTxt | None = None
    observacao: str | None = Field(None, max_length=2000)


class CategoriaIn(BaseModel):
    nome: str = Field(min_length=2, max_length=60)
    tipo: TipoTxt
    ativo: bool = True


def _s(c: ContainerDep) -> ServicoFinanceiro:
    assert c.financeiro is not None
    return c.financeiro


@router.get("/financeiro/categorias")
def categorias(c: ContainerDep, col: ColaboradorDep) -> list[dict[str, Any]]:
    return _s(c).categorias(col)


@router.post("/financeiro/categorias", status_code=status.HTTP_201_CREATED)
def criar_categoria(c: ContainerDep, col: ColaboradorDep, corpo: CategoriaIn) -> dict[str, Any]:
    return _s(c).salvar_categoria(col, None, corpo.nome, corpo.tipo, True)


@router.put("/financeiro/categorias/{categoria_id}")
def salvar_categoria(
    c: ContainerDep, col: ColaboradorDep, categoria_id: UUID, corpo: CategoriaIn
) -> dict[str, Any]:
    return _s(c).salvar_categoria(col, categoria_id, corpo.nome, corpo.tipo, corpo.ativo)


@router.get("/financeiro/lancamentos")
def listar(
    c: ContainerDep,
    col: ColaboradorDep,
    ano: int | None = None,
    mes: Annotated[int | None, Query(ge=1, le=12)] = None,
    tipo: TipoTxt | None = None,
    status_: Annotated[StatusTxt | None, Query(alias="status")] = None,
    categoria_id: UUID | None = None,
    conta_id: UUID | None = None,
    busca: str | None = None,
    atrasados: bool = False,
) -> list[dict[str, Any]]:
    return _s(c).listar(
        col, ano=ano, mes=mes, tipo=tipo, status=status_, categoria_id=categoria_id,
        conta_id=conta_id, busca=busca, atrasados=atrasados,
    )  # fmt: skip


@router.post("/financeiro/lancamentos", status_code=status.HTTP_201_CREATED)
def criar(c: ContainerDep, col: ColaboradorDep, corpo: LancamentoIn) -> dict[str, Any]:
    return _s(c).criar(col, corpo.model_dump())


@router.get("/financeiro/lancamentos/{lancamento_id}")
def obter(c: ContainerDep, col: ColaboradorDep, lancamento_id: UUID) -> dict[str, Any]:
    return _s(c).obter(col, lancamento_id)


@router.patch("/financeiro/lancamentos/{lancamento_id}")
def atualizar(
    c: ContainerDep, col: ColaboradorDep, lancamento_id: UUID, corpo: LancamentoPatch
) -> dict[str, Any]:
    return _s(c).atualizar(col, lancamento_id, corpo.model_dump(exclude_unset=True))


@router.delete("/financeiro/lancamentos/{lancamento_id}", status_code=status.HTTP_204_NO_CONTENT)
def remover(c: ContainerDep, col: ColaboradorDep, lancamento_id: UUID) -> Response:
    _s(c).remover(col, lancamento_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/financeiro/resumo")
def resumo(
    c: ContainerDep, col: ColaboradorDep, ano: int, mes: Annotated[int, Query(ge=1, le=12)]
) -> dict[str, Any]:
    return _s(c).resumo(col, ano, mes)
