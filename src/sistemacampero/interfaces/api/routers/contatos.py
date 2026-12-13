"""Site institucional: formulário público "Solicitar demonstração"."""

from __future__ import annotations

import hashlib
from typing import Annotated, Any

from fastapi import APIRouter, Query, Request, Response, status
from pydantic import BaseModel, EmailStr, Field

from sistemacampero.interfaces.api.deps import ColaboradorDep, ContainerDep

router = APIRouter(tags=["site"])


def hash_ip(request: Request) -> str | None:
    """IP pseudonimizado (hash truncado): serve para abuso/prova, não identifica sozinho."""
    ip = request.client.host if request.client else None
    return hashlib.sha256(ip.encode()).hexdigest()[:24] if ip else None


class CampanhaIn(BaseModel):
    """De onde a pessoa veio (UTM do link e site anterior). Tudo opcional e sem dado pessoal."""

    fonte: str | None = Field(None, max_length=200)
    meio: str | None = Field(None, max_length=200)
    campanha: str | None = Field(None, max_length=200)
    conteudo: str | None = Field(None, max_length=200)
    referencia: str | None = Field(None, max_length=500)


class VisitaIn(CampanhaIn):
    pagina: str = Field("/", max_length=500)


class ContatoIn(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    email: EmailStr
    telefone: str | None = Field(None, max_length=40)
    fazenda: str | None = Field(None, max_length=160)
    hectares: int | None = Field(None, ge=0, le=10_000_000)
    maquinas: int | None = Field(None, ge=0, le=100_000)
    mensagem: str | None = Field(None, max_length=2000)
    origem: str = Field("site", max_length=60)
    politica_versao: str | None = Field(None, max_length=40)
    aceita_novidades: bool = False  # opt-in: nunca vem marcado
    campanha: CampanhaIn | None = None
    # Armadilha para robôs: o campo fica escondido no site; pessoas não o preenchem.
    website: str | None = Field(None, max_length=200)


@router.post("/contatos", status_code=status.HTTP_202_ACCEPTED)
def solicitar_demonstracao(c: ContainerDep, request: Request, corpo: ContatoIn) -> dict[str, str]:
    """Público (sem login). Limitado por IP no middleware de proteção."""
    if corpo.website:  # robô: responde igual, não grava
        return {"status": "recebido"}
    assert c.contatos is not None
    dados = corpo.model_dump(exclude={"website", "campanha"})
    dados["email"] = dados["email"].lower()
    if c.campanhas is not None:
        dados.update(
            c.campanhas.origem_do_contato(
                corpo.campanha.model_dump() if corpo.campanha else {},
                request.headers.get("user-agent"),
            )
        )
    c.contatos.registrar(dados, hash_ip(request))
    return {"status": "recebido"}


@router.post("/site/visitas", status_code=status.HTTP_204_NO_CONTENT)
def registrar_visita(c: ContainerDep, request: Request, corpo: VisitaIn) -> Response:
    """Público. Medição sem cookies: conta visitas e a campanha, sem identificar a pessoa."""
    if c.campanhas is not None:
        ip = request.client.host if request.client else None
        c.campanhas.registrar_visita(corpo.model_dump(), ip, request.headers.get("user-agent"))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/os/campanhas", tags=["serrano-os"])
def painel_campanhas(
    c: ContainerDep, col: ColaboradorDep, dias: Annotated[int, Query(ge=1, le=366)] = 30
) -> dict[str, Any]:
    assert c.campanhas is not None
    return c.campanhas.painel(col, dias)
