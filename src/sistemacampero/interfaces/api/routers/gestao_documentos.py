"""Serrano OS · documentos: arquivos com versões e páginas de texto do time."""

from __future__ import annotations

from datetime import date
from typing import Annotated, Any, Literal
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, File, Form, Response, UploadFile, status
from pydantic import BaseModel, Field

from sistemacampero.application.gestao.documentos import ServicoDocumentos, tipo_do_arquivo
from sistemacampero.interfaces.api.deps import ColaboradorDep, ContainerDep

router = APIRouter(prefix="/os", tags=["serrano-os"])

PastaTxt = Literal[
    "geral", "contratos", "propostas", "financeiro", "juridico", "processos", "tecnico",
    "marketing", "pessoas",
]  # fmt: skip


class PaginaIn(BaseModel):
    titulo: str = Field(min_length=2, max_length=200)
    pasta: PastaTxt = "geral"
    descricao: str | None = Field(None, max_length=2000)
    conteudo: str | None = Field(None, max_length=200_000)
    conta_id: UUID | None = None
    projeto_id: UUID | None = None
    validade: date | None = None
    restrito: bool = False


class DocumentoPatch(BaseModel):
    titulo: str | None = Field(None, min_length=2, max_length=200)
    pasta: PastaTxt | None = None
    descricao: str | None = Field(None, max_length=2000)
    conteudo: str | None = Field(None, max_length=200_000)
    conta_id: UUID | None = None
    projeto_id: UUID | None = None
    validade: date | None = None
    restrito: bool | None = None


def _s(c: ContainerDep) -> ServicoDocumentos:
    assert c.documentos is not None
    return c.documentos


@router.get("/documentos")
def listar(
    c: ContainerDep,
    col: ColaboradorDep,
    pasta: PastaTxt | None = None,
    conta_id: UUID | None = None,
    projeto_id: UUID | None = None,
    busca: str | None = None,
    vencendo: bool = False,
) -> dict[str, Any]:
    return _s(c).listar(
        col, pasta=pasta, conta_id=conta_id, projeto_id=projeto_id, busca=busca,
        vencendo=vencendo,
    )  # fmt: skip


@router.post("/documentos/paginas", status_code=status.HTTP_201_CREATED)
def criar_pagina(c: ContainerDep, col: ColaboradorDep, corpo: PaginaIn) -> dict[str, Any]:
    return _s(c).criar_pagina(col, corpo.model_dump())


@router.post("/documentos/arquivos", status_code=status.HTTP_201_CREATED)
def criar_arquivo(
    c: ContainerDep,
    col: ColaboradorDep,
    arquivo: Annotated[UploadFile, File()],
    titulo: Annotated[str | None, Form(max_length=200)] = None,
    pasta: Annotated[PastaTxt, Form()] = "geral",
    descricao: Annotated[str | None, Form(max_length=2000)] = None,
    conta_id: Annotated[UUID | None, Form()] = None,
    projeto_id: Annotated[UUID | None, Form()] = None,
    validade: Annotated[date | None, Form()] = None,
    restrito: Annotated[bool, Form()] = False,
) -> dict[str, Any]:
    campos = {
        "titulo": titulo, "pasta": pasta, "descricao": descricao, "conta_id": conta_id,
        "projeto_id": projeto_id, "validade": validade, "restrito": restrito,
    }  # fmt: skip
    return _s(c).criar_arquivo(
        col, campos, arquivo.filename or "arquivo", arquivo.content_type or "", arquivo.file
    )


@router.get("/documentos/{documento_id}")
def obter(c: ContainerDep, col: ColaboradorDep, documento_id: UUID) -> dict[str, Any]:
    return _s(c).obter(col, documento_id)


@router.patch("/documentos/{documento_id}")
def atualizar(
    c: ContainerDep, col: ColaboradorDep, documento_id: UUID, corpo: DocumentoPatch
) -> dict[str, Any]:
    return _s(c).atualizar(col, documento_id, corpo.model_dump(exclude_unset=True))


@router.post("/documentos/{documento_id}/versoes", status_code=status.HTTP_201_CREATED)
def nova_versao(
    c: ContainerDep,
    col: ColaboradorDep,
    documento_id: UUID,
    arquivo: Annotated[UploadFile, File()],
    nota: Annotated[str | None, Form(max_length=500)] = None,
) -> dict[str, Any]:
    return _s(c).nova_versao(
        col, documento_id, arquivo.filename or "arquivo", arquivo.content_type or "",
        arquivo.file, nota,
    )  # fmt: skip


@router.get("/documentos/{documento_id}/arquivo")
def baixar(
    c: ContainerDep,
    col: ColaboradorDep,
    documento_id: UUID,
    versao: int | None = None,
    inline: bool = False,
) -> Response:
    v, dados = _s(c).arquivo(col, documento_id, versao)
    nome = v["nome_arquivo"]
    ascii_ = nome.encode("ascii", "replace").decode().replace('"', "").replace("?", "_")
    # Tipo recalculado pela extensão (vale também para arquivos antigos); só PDF, imagem e
    # texto abrem na aba, o resto sempre baixa.
    tipo, abre = tipo_do_arquivo(nome)
    disp = "inline" if inline and abre else "attachment"
    return Response(
        dados,
        media_type=tipo,
        headers={
            "Content-Disposition": f"{disp}; filename=\"{ascii_}\"; filename*=UTF-8''{quote(nome)}",
            "Content-Security-Policy": "default-src 'none'; img-src 'self'; sandbox",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.delete("/documentos/{documento_id}", status_code=status.HTTP_204_NO_CONTENT)
def remover(c: ContainerDep, col: ColaboradorDep, documento_id: UUID) -> Response:
    _s(c).remover(col, documento_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------- anexos de tarefa
@router.get("/tarefas/{tarefa_id}/anexos")
def anexos_da_tarefa(c: ContainerDep, col: ColaboradorDep, tarefa_id: UUID) -> list[dict[str, Any]]:
    return _s(c).anexos_da_tarefa(col, tarefa_id)


@router.post("/tarefas/{tarefa_id}/anexos", status_code=status.HTTP_201_CREATED)
def anexar_na_tarefa(
    c: ContainerDep,
    col: ColaboradorDep,
    tarefa_id: UUID,
    arquivo: Annotated[UploadFile, File()],
    entregar: Annotated[bool, Form()] = False,
    nota: Annotated[str | None, Form(max_length=2000)] = None,
) -> dict[str, Any]:
    """Anexa um arquivo à tarefa; com ``entregar``, manda para revisão e avisa quem pediu."""
    return _s(c).anexar_na_tarefa(
        col, tarefa_id, arquivo.filename or "arquivo", arquivo.content_type or "", arquivo.file,
        entregar=entregar, nota=nota,
    )  # fmt: skip
