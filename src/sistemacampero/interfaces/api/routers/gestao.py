"""Serrano OS (gestão interna): sessão do colaborador, equipe, permissões e linha do tempo."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, EmailStr, Field

from sistemacampero.application.gestao.colaboradores import ServicoColaboradores
from sistemacampero.domain.errors import NaoEncontrado
from sistemacampero.domain.gestao.acesso import (
    MATRIZ,
    ROTULO_PAPEL,
    Colaborador,
    Modulo,
    Nivel,
    PapelOS,
    modulo_da_entidade,
    permissoes_efetivas,
    validar_ajustes,
    validar_papeis,
)
from sistemacampero.interfaces.api.deps import ColaboradorDep, ContainerDep, exigir_os

router = APIRouter(prefix="/os", tags=["serrano-os"])

VerEquipe = Annotated[Colaborador, Depends(exigir_os(Modulo.CONFIGURACOES, Nivel.LER))]
EditarEquipe = Annotated[Colaborador, Depends(exigir_os(Modulo.CONFIGURACOES, Nivel.EDITAR))]

NivelTxt = Literal["nenhum", "ler", "editar"]
PapelTxt = Literal["admin", "comercial", "operacao", "financeiro"]


class EuOut(BaseModel):
    id: UUID
    nome: str
    email: str
    papeis: list[str]
    permissoes: dict[str, str]


class ColaboradorOut(BaseModel):
    id: UUID
    nome: str
    email: str
    papeis: list[str]
    ajustes: dict[str, str]
    permissoes: dict[str, str]
    ativo: bool
    vinculado: bool  # já entrou no OS (ou já tinha login com o e-mail)
    ultimo_acesso_em: datetime | None
    criado_em: datetime


class ColaboradorIn(BaseModel):
    email: EmailStr
    nome: str = Field(min_length=2, max_length=120)
    papeis: list[PapelTxt] = Field(min_length=1)
    permissoes: dict[str, NivelTxt] = Field(default_factory=dict)


class ColaboradorPatch(BaseModel):
    nome: str | None = Field(None, min_length=2, max_length=120)
    papeis: list[PapelTxt] | None = Field(None, min_length=1)
    permissoes: dict[str, NivelTxt] | None = None
    ativo: bool | None = None


class RegistroIn(BaseModel):
    tipo: Literal["nota", "ligacao", "reuniao", "email", "whatsapp"] = "nota"
    texto: str = Field(min_length=1, max_length=5000)


def _saida(linha: dict[str, Any]) -> ColaboradorOut:
    papeis = validar_papeis(linha["papeis"])
    ajustes = validar_ajustes(linha.get("permissoes") or {})
    return ColaboradorOut(
        id=linha["id"],
        nome=linha["nome"],
        email=linha["email"],
        papeis=[str(p) for p in papeis],
        ajustes={str(m): str(n) for m, n in ajustes.items()},
        permissoes={str(m): str(n) for m, n in permissoes_efetivas(papeis, ajustes).items()},
        ativo=linha["ativo"],
        vinculado=linha.get("usuario_id") is not None,
        ultimo_acesso_em=linha.get("ultimo_acesso_em"),
        criado_em=linha["criado_em"],
    )


def _servico(c: ContainerDep) -> ServicoColaboradores:
    assert c.colaboradores is not None
    return c.colaboradores


# ------------------------------------------------------------------ sessão
@router.get("/eu", response_model=EuOut)
def eu(col: ColaboradorDep) -> EuOut:
    """Quem está logado e o que pode fazer em cada módulo (o menu do OS se monta com isto)."""
    return EuOut(
        id=col.id,
        nome=col.nome,
        email=col.email,
        papeis=[str(p) for p in col.papeis],
        permissoes={str(m): str(n) for m, n in col.permissoes.items()},
    )


@router.get("/papeis")
def papeis(_: ColaboradorDep) -> list[dict[str, Any]]:
    """Matriz padrão de cada papel, para a tela de permissões."""
    return [
        {
            "papel": str(p),
            "rotulo": ROTULO_PAPEL[p],
            "permissoes": {str(m): str(n) for m, n in MATRIZ[p].items()},
        }
        for p in PapelOS
    ]


# ------------------------------------------------------------------ equipe
@router.get("/colaboradores", response_model=list[ColaboradorOut])
def listar_colaboradores(c: ContainerDep, _: VerEquipe) -> list[ColaboradorOut]:
    return [_saida(linha) for linha in _servico(c).listar()]


@router.post("/colaboradores", response_model=ColaboradorOut, status_code=status.HTTP_201_CREATED)
def criar_colaborador(c: ContainerDep, col: EditarEquipe, corpo: ColaboradorIn) -> ColaboradorOut:
    linha = _servico(c).criar(
        col, str(corpo.email), corpo.nome, list(corpo.papeis), dict(corpo.permissoes)
    )
    return _saida(linha)


@router.patch("/colaboradores/{colaborador_id}", response_model=ColaboradorOut)
def atualizar_colaborador(
    c: ContainerDep, col: EditarEquipe, colaborador_id: UUID, corpo: ColaboradorPatch
) -> ColaboradorOut:
    campos = corpo.model_dump(exclude_unset=True)
    return _saida(_servico(c).atualizar(col, colaborador_id, campos))


# ------------------------------------------------------------------ linha do tempo
def _restrito(c: ContainerDep, col: Colaborador, entidade: str, entidade_id: str) -> None:
    """Documento restrito: o histórico segue a mesma regra de acesso do documento."""
    if entidade == "documento" and c.documentos is not None:
        try:
            doc_id = UUID(entidade_id)
        except ValueError:
            raise NaoEncontrado(
                "Documento não encontrado.", codigo="OS_DOCUMENTO_INEXISTENTE"
            ) from None
        c.documentos.verificar_acesso(col, doc_id)


@router.get("/historico/{entidade}/{entidade_id}")
def historico(
    c: ContainerDep,
    col: ColaboradorDep,
    entidade: str,
    entidade_id: str,
    limite: Annotated[int, Query(ge=1, le=200)] = 50,
    antes_de: int | None = None,
) -> list[dict[str, Any]]:
    col.exigir(modulo_da_entidade(entidade), Nivel.LER)
    _restrito(c, col, entidade, entidade_id)
    return _servico(c).historico(entidade, entidade_id, limite, antes_de)


@router.post("/historico/{entidade}/{entidade_id}", status_code=status.HTTP_201_CREATED)
def registrar(
    c: ContainerDep, col: ColaboradorDep, entidade: str, entidade_id: str, corpo: RegistroIn
) -> dict[str, Any]:
    col.exigir(modulo_da_entidade(entidade), Nivel.EDITAR)
    _restrito(c, col, entidade, entidade_id)
    return _servico(c).registrar_no_historico(col, entidade, entidade_id, corpo.tipo, corpo.texto)


@router.delete("/historico/{registro_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_registro(c: ContainerDep, col: ColaboradorDep, registro_id: int) -> None:
    """Exclui um comentário ou contato registrado à mão (fica "excluído por X")."""
    s = _servico(c)
    linha = s.registro_do_historico(registro_id)
    col.exigir(modulo_da_entidade(linha["entidade"]), Nivel.LER)
    _restrito(c, col, linha["entidade"], linha["entidade_id"])
    s.excluir_do_historico(col, registro_id)


# ------------------------------------------------------------------ auditoria
@router.get("/auditoria")
def auditoria(
    c: ContainerDep,
    _: EditarEquipe,
    limite: Annotated[int, Query(ge=1, le=200)] = 50,
    antes_de: int | None = None,
) -> list[dict[str, Any]]:
    """Toda alteração feita no OS: quem, quando, o quê (só administradores)."""
    assert c.repo_colaboradores is not None
    return c.repo_colaboradores.auditoria(limite, antes_de)
