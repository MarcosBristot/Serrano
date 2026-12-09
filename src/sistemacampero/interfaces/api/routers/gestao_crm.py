"""Serrano OS · clientes e comercial: contas, contatos, funil e vínculo com o app."""

from __future__ import annotations

from datetime import date
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Response, status
from pydantic import BaseModel, Field

from sistemacampero.application.gestao.crm import ServicoCrm
from sistemacampero.interfaces.api.deps import ColaboradorDep, ContainerDep

router = APIRouter(prefix="/os", tags=["serrano-os"])

EstagioTxt = Literal["lead", "negociacao", "cliente", "inativo"]
OrigemTxt = Literal["site", "indicacao", "evento", "prospeccao", "app", "outro"]
EtapaTxt = Literal[
    "novo", "qualificado", "demonstracao", "proposta", "negociacao", "ganha", "perdida"
]


class ContaIn(BaseModel):
    nome: str = Field(min_length=2, max_length=160)
    documento: str | None = Field(None, max_length=20)
    email: str | None = Field(None, max_length=254)
    telefone: str | None = Field(None, max_length=40)
    cidade: str | None = Field(None, max_length=80)
    uf: str | None = Field(None, max_length=2)
    hectares: int | None = Field(None, ge=0, le=10_000_000)
    maquinas: int | None = Field(None, ge=0, le=100_000)
    marcas: list[str] = Field(default_factory=list, max_length=20)
    estagio: EstagioTxt = "lead"
    origem: OrigemTxt = "outro"
    observacoes: str | None = Field(None, max_length=5000)
    responsavel_id: UUID | None = None
    organizacao_id: UUID | None = None


class ContaPatch(BaseModel):
    nome: str | None = Field(None, min_length=2, max_length=160)
    documento: str | None = Field(None, max_length=20)
    email: str | None = Field(None, max_length=254)
    telefone: str | None = Field(None, max_length=40)
    cidade: str | None = Field(None, max_length=80)
    uf: str | None = Field(None, max_length=2)
    hectares: int | None = Field(None, ge=0, le=10_000_000)
    maquinas: int | None = Field(None, ge=0, le=100_000)
    marcas: list[str] | None = Field(None, max_length=20)
    estagio: EstagioTxt | None = None
    origem: OrigemTxt | None = None
    observacoes: str | None = Field(None, max_length=5000)
    responsavel_id: UUID | None = None
    organizacao_id: UUID | None = None


class PessoaIn(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    cargo: str | None = Field(None, max_length=80)
    telefone: str | None = Field(None, max_length=40)
    email: str | None = Field(None, max_length=254)
    principal: bool = False


class PessoaPatch(BaseModel):
    nome: str | None = Field(None, min_length=2, max_length=120)
    cargo: str | None = Field(None, max_length=80)
    telefone: str | None = Field(None, max_length=40)
    email: str | None = Field(None, max_length=254)
    principal: bool | None = None


class NovaConta(BaseModel):
    nome: str = Field(min_length=2, max_length=160)
    telefone: str | None = Field(None, max_length=40)
    email: str | None = Field(None, max_length=254)
    cidade: str | None = Field(None, max_length=80)
    uf: str | None = Field(None, max_length=2)
    maquinas: int | None = Field(None, ge=0, le=100_000)


class OportunidadeIn(BaseModel):
    titulo: str = Field(min_length=2, max_length=160)
    conta_id: UUID | None = None
    nova_conta: NovaConta | None = None
    etapa: EtapaTxt = "novo"
    plano_codigo: str | None = Field(None, max_length=40)
    ciclo: Literal["mensal", "anual"] | None = None
    maquinas: int | None = Field(None, ge=0, le=100_000)
    valor_mensal_centavos: int | None = Field(None, ge=0, le=100_000_000)
    previsao_fechamento: date | None = None
    origem: OrigemTxt = "outro"
    responsavel_id: UUID | None = None


class OportunidadePatch(BaseModel):
    titulo: str | None = Field(None, min_length=2, max_length=160)
    etapa: EtapaTxt | None = None
    plano_codigo: str | None = Field(None, max_length=40)
    ciclo: Literal["mensal", "anual"] | None = None
    maquinas: int | None = Field(None, ge=0, le=100_000)
    valor_mensal_centavos: int | None = Field(None, ge=0, le=100_000_000)
    previsao_fechamento: date | None = None
    motivo_perda: str | None = Field(None, max_length=500)
    origem: OrigemTxt | None = None
    responsavel_id: UUID | None = None


def _crm(c: ContainerDep) -> ServicoCrm:
    assert c.crm is not None
    return c.crm


# ------------------------------------------------------------------ contas
@router.get("/contas")
def listar_contas(
    c: ContainerDep,
    col: ColaboradorDep,
    estagio: EstagioTxt | None = None,
    busca: str | None = None,
    responsavel_id: UUID | None = None,
) -> list[dict[str, Any]]:
    return _crm(c).listar_contas(col, estagio, busca, responsavel_id)


@router.post("/contas", status_code=status.HTTP_201_CREATED)
def criar_conta(c: ContainerDep, col: ColaboradorDep, corpo: ContaIn) -> dict[str, Any]:
    return _crm(c).criar_conta(col, corpo.model_dump())


@router.get("/contas/{conta_id}")
def ficha_conta(c: ContainerDep, col: ColaboradorDep, conta_id: UUID) -> dict[str, Any]:
    return _crm(c).ficha(col, conta_id)


@router.patch("/contas/{conta_id}")
def atualizar_conta(
    c: ContainerDep, col: ColaboradorDep, conta_id: UUID, corpo: ContaPatch
) -> dict[str, Any]:
    return _crm(c).atualizar_conta(col, conta_id, corpo.model_dump(exclude_unset=True))


@router.post("/contas/{conta_id}/pessoas", status_code=status.HTTP_201_CREATED)
def criar_pessoa(
    c: ContainerDep, col: ColaboradorDep, conta_id: UUID, corpo: PessoaIn
) -> dict[str, Any]:
    return _crm(c).criar_pessoa(col, conta_id, corpo.model_dump())


@router.patch("/pessoas/{pessoa_id}")
def atualizar_pessoa(
    c: ContainerDep, col: ColaboradorDep, pessoa_id: UUID, corpo: PessoaPatch
) -> dict[str, Any]:
    return _crm(c).atualizar_pessoa(col, pessoa_id, corpo.model_dump(exclude_unset=True))


@router.delete("/pessoas/{pessoa_id}", status_code=status.HTTP_204_NO_CONTENT)
def remover_pessoa(c: ContainerDep, col: ColaboradorDep, pessoa_id: UUID) -> Response:
    _crm(c).remover_pessoa(col, pessoa_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------ funil
@router.get("/funil")
def funil(c: ContainerDep, col: ColaboradorDep) -> dict[str, Any]:
    """Oportunidades abertas e fechadas nos últimos 60 dias, com totais do funil."""
    return _crm(c).funil(col)


@router.post("/oportunidades", status_code=status.HTTP_201_CREATED)
def criar_oportunidade(
    c: ContainerDep, col: ColaboradorDep, corpo: OportunidadeIn
) -> dict[str, Any]:
    campos = corpo.model_dump(exclude={"nova_conta"}, exclude_none=True)
    nova = corpo.nova_conta.model_dump() if corpo.nova_conta else None
    return _crm(c).criar_oportunidade(col, campos, nova)


@router.get("/oportunidades/{oportunidade_id}")
def oportunidade(c: ContainerDep, col: ColaboradorDep, oportunidade_id: UUID) -> dict[str, Any]:
    return _crm(c).oportunidade(col, oportunidade_id)


@router.patch("/oportunidades/{oportunidade_id}")
def atualizar_oportunidade(
    c: ContainerDep, col: ColaboradorDep, oportunidade_id: UUID, corpo: OportunidadePatch
) -> dict[str, Any]:
    return _crm(c).atualizar_oportunidade(
        col, oportunidade_id, corpo.model_dump(exclude_unset=True)
    )


@router.delete("/oportunidades/{oportunidade_id}", status_code=status.HTTP_204_NO_CONTENT)
def remover_oportunidade(c: ContainerDep, col: ColaboradorDep, oportunidade_id: UUID) -> Response:
    _crm(c).remover_oportunidade(col, oportunidade_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/comercial/importar")
def importar(c: ContainerDep, col: ColaboradorDep) -> dict[str, int]:
    """Puxa agora os leads do site e os pedidos de plano (o worker faz isso a cada 5 minutos)."""
    return {"importados": _crm(c).importar(col)}


# ------------------------------------------------------------------ apoio
@router.get("/planos")
def planos(c: ContainerDep, col: ColaboradorDep) -> list[dict[str, Any]]:
    return _crm(c).planos(col)


@router.get("/produto/organizacoes")
def organizacoes_produto(c: ContainerDep, col: ColaboradorDep) -> list[dict[str, Any]]:
    """Fazendas cadastradas no app, com plano e uso, para vincular às contas."""
    return _crm(c).organizacoes_produto(col)


@router.get("/responsaveis")
def responsaveis(c: ContainerDep, _: ColaboradorDep) -> list[dict[str, Any]]:
    """Colaboradores ativos (id e nome), para escolher o responsável de contas e oportunidades."""
    assert c.repo_colaboradores is not None
    return [{"id": x["id"], "nome": x["nome"]} for x in c.repo_colaboradores.listar() if x["ativo"]]


@router.get("/resumo")
def resumo(c: ContainerDep, col: ColaboradorDep) -> dict[str, Any]:
    return _crm(c).resumo(col)
