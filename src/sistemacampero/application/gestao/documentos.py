"""Serrano OS: documentos do time (arquivos com versões e páginas de texto).

O arquivo vai para o Storage por conteúdo (sha256): reenviar o mesmo arquivo não duplica bytes.
Documento restrito só aparece para administradores e para quem o criou.
"""

from __future__ import annotations

import hashlib
import re
import tempfile
from collections.abc import Callable
from datetime import date, timedelta
from typing import Any, BinaryIO, Protocol, cast
from uuid import UUID

from sistemacampero.application.gestao.colaboradores import (
    RepositorioColaboradores,
    RepositorioHistorico,
    colaborador_de,
)
from sistemacampero.application.gestao.tarefas import RepositorioTarefas
from sistemacampero.domain.errors import Invalido, NaoEncontrado, Proibido
from sistemacampero.domain.gestao.acesso import Colaborador, Modulo, Nivel
from sistemacampero.domain.gestao.tempo import hoje_local
from sistemacampero.domain.ports import Armazenamento

BUCKET = "os-documentos"
PASTAS = (
    "geral", "contratos", "propostas", "financeiro", "juridico", "processos", "tecnico",
    "marketing", "pessoas",
)  # fmt: skip
AVISO_VALIDADE_DIAS = 30
_EXT = re.compile(r"\.([A-Za-z0-9]{1,10})$")


class RepositorioDocumentos(Protocol):
    def listar(
        self, *, leitor_id: UUID | None, pasta: str | None = None, conta_id: UUID | None = None,
        projeto_id: UUID | None = None, busca: str | None = None,
        vencendo_ate: date | None = None,
    ) -> list[dict[str, Any]]: ...  # fmt: skip
    def contagem_por_pasta(self, leitor_id: UUID | None) -> dict[str, int]: ...
    def obter(self, documento_id: UUID) -> dict[str, Any] | None: ...
    def versoes(self, documento_id: UUID) -> list[dict[str, Any]]: ...
    def versao(self, documento_id: UUID, numero: int) -> dict[str, Any] | None: ...
    def criar(self, campos: dict[str, Any]) -> UUID: ...
    def atualizar(self, documento_id: UUID, campos: dict[str, Any]) -> None: ...
    def adicionar_versao(self, documento_id: UUID, dados: dict[str, Any]) -> int: ...
    def remover(self, documento_id: UUID) -> list[str]: ...
    def caminho_em_uso(self, caminho: str) -> bool: ...
    def vencendo(self, ate: date) -> list[dict[str, Any]]: ...


def tamanho_legivel(n: int) -> str:
    for unidade in ("B", "KB", "MB"):
        if n < 1024 or unidade == "MB":
            return (
                f"{n:.0f} {unidade}" if unidade == "B" else f"{n:.1f} {unidade}".replace(".", ",")
            )
        n /= 1024  # type: ignore[assignment]
    return str(n)


class ServicoDocumentos:
    def __init__(
        self,
        repo: RepositorioDocumentos,
        colaboradores: RepositorioColaboradores,
        historico: RepositorioHistorico,
        notificacoes: RepositorioTarefas,
        storage: Armazenamento,
        max_bytes: int = 50 * 1024**2,
        hoje: Callable[[], date] = hoje_local,
    ) -> None:
        self._repo = repo
        self._colaboradores = colaboradores
        self._historico = historico
        self._notificacoes = notificacoes
        self._storage = storage
        self._max = max_bytes
        self._hoje = hoje

    # ------------------------------------------------------------------ apoio
    def _registrar(self, autor: Colaborador | None, doc_id: UUID, texto: str) -> None:
        self._historico.registrar(
            "documento", str(doc_id), "mudanca", texto, {}, autor.id if autor else None
        )

    @staticmethod
    def _leitor(quem: Colaborador) -> UUID | None:
        return None if quem.admin else quem.id

    def _doc(self, quem: Colaborador, documento_id: UUID) -> dict[str, Any]:
        quem.exigir(Modulo.DOCUMENTOS, Nivel.LER)
        doc = self._repo.obter(documento_id)
        if doc is None or (doc["restrito"] and not quem.admin and doc["criado_por"] != quem.id):
            raise NaoEncontrado("Documento não encontrado.", codigo="OS_DOCUMENTO_INEXISTENTE")
        return doc

    def verificar_acesso(self, quem: Colaborador, documento_id: UUID) -> None:
        self._doc(quem, documento_id)

    def _editavel(self, quem: Colaborador, documento_id: UUID) -> dict[str, Any]:
        doc = self._doc(quem, documento_id)
        quem.exigir(Modulo.DOCUMENTOS, Nivel.EDITAR)
        return doc

    def _validar(self, campos: dict[str, Any]) -> dict[str, Any]:
        limpo: dict[str, Any] = {
            k: (v.strip() or None) if isinstance(v, str) and k != "conteudo" else v
            for k, v in campos.items()
        }
        if "titulo" in limpo and (not limpo["titulo"] or len(limpo["titulo"]) < 2):
            raise Invalido("Dê um título ao documento.", codigo="OS_TITULO")
        if "pasta" in limpo and limpo["pasta"] not in PASTAS:
            raise Invalido("Pasta inválida.", codigo="OS_PASTA")
        return limpo

    def _gravar_arquivo(self, nome: str, content_type: str, dados: BinaryIO) -> dict[str, Any]:
        """Copia para um temporário calculando o sha256 e o tamanho; depois grava no Storage."""
        nome = (nome or "arquivo").replace("\\", "/").rsplit("/", 1)[-1].strip()[:255] or "arquivo"
        h = hashlib.sha256()
        tamanho = 0
        with tempfile.SpooledTemporaryFile(max_size=8 * 1024**2) as tmp:
            while bloco := dados.read(1024 * 1024):
                tamanho += len(bloco)
                if tamanho > self._max:
                    raise Invalido(
                        f"Arquivo maior que {self._max // 1024**2} MB.", codigo="OS_ARQUIVO_GRANDE"
                    )
                h.update(bloco)
                tmp.write(bloco)
            if tamanho == 0:
                raise Invalido("O arquivo está vazio.", codigo="OS_ARQUIVO_VAZIO")
            sha = h.hexdigest()
            ext = _EXT.search(nome)
            caminho = f"docs/{sha}{'.' + ext.group(1).lower() if ext else ''}"
            if not self._storage.existe(BUCKET, caminho):
                tmp.seek(0)
                self._storage.gravar(
                    BUCKET, caminho, cast(BinaryIO, tmp), content_type or "application/octet-stream"
                )
        return {
            "nome_arquivo": nome, "content_type": content_type or "application/octet-stream",
            "tamanho": tamanho, "sha256": sha, "caminho": caminho,
        }  # fmt: skip

    # ------------------------------------------------------------------ leitura
    def listar(
        self, quem: Colaborador, *, pasta: str | None = None, conta_id: UUID | None = None,
        projeto_id: UUID | None = None, busca: str | None = None, vencendo: bool = False,
    ) -> dict[str, Any]:  # fmt: skip
        quem.exigir(Modulo.DOCUMENTOS, Nivel.LER)
        leitor = self._leitor(quem)
        itens = self._repo.listar(
            leitor_id=leitor, pasta=pasta, conta_id=conta_id, projeto_id=projeto_id,
            busca=(busca or "").strip() or None,
            vencendo_ate=self._hoje() + timedelta(days=AVISO_VALIDADE_DIAS) if vencendo else None,
        )  # fmt: skip
        return {"itens": itens, "pastas": self._repo.contagem_por_pasta(leitor)}

    def obter(self, quem: Colaborador, documento_id: UUID) -> dict[str, Any]:
        doc = self._doc(quem, documento_id)
        pode_editar = quem.pode(Modulo.DOCUMENTOS, Nivel.EDITAR)
        return {
            **doc,
            "versoes": self._repo.versoes(documento_id) if doc["tipo"] == "arquivo" else [],
            "pode_editar": pode_editar,
            "pode_remover": pode_editar and (quem.admin or doc["criado_por"] == quem.id),
        }

    def arquivo(
        self, quem: Colaborador, documento_id: UUID, numero: int | None = None
    ) -> tuple[dict[str, Any], bytes]:
        doc = self._doc(quem, documento_id)
        versao = self._repo.versao(documento_id, numero or doc["versao_atual"])
        if versao is None:
            raise NaoEncontrado("Versão não encontrada.", codigo="OS_VERSAO_INEXISTENTE")
        return versao, self._storage.ler(BUCKET, versao["caminho"])

    # ------------------------------------------------------------------ escrita
    def criar_pagina(self, autor: Colaborador, campos: dict[str, Any]) -> dict[str, Any]:
        autor.exigir(Modulo.DOCUMENTOS, Nivel.EDITAR)
        limpo = self._validar(campos)
        doc_id = self._repo.criar(
            {**limpo, "tipo": "pagina", "criado_por": autor.id, "atualizado_por": autor.id}
        )
        self._registrar(autor, doc_id, f"{autor.nome} criou a página.")
        return self.obter(autor, doc_id)

    def criar_arquivo(
        self, autor: Colaborador, campos: dict[str, Any], nome: str, content_type: str,
        dados: BinaryIO,
    ) -> dict[str, Any]:  # fmt: skip
        autor.exigir(Modulo.DOCUMENTOS, Nivel.EDITAR)
        if not (campos.get("titulo") or "").strip():
            campos["titulo"] = re.sub(r"\.[^.]+$", "", nome or "") or "Documento"
        limpo = self._validar(campos)
        arquivo = self._gravar_arquivo(nome, content_type, dados)
        doc_id = self._repo.criar(
            {**limpo, "tipo": "arquivo", "criado_por": autor.id, "atualizado_por": autor.id}
        )
        self._repo.adicionar_versao(doc_id, {**arquivo, "enviado_por": autor.id})
        self._registrar(
            autor, doc_id,
            f"{autor.nome} enviou {arquivo['nome_arquivo']}"
            f" ({tamanho_legivel(arquivo['tamanho'])}).",
        )  # fmt: skip
        return self.obter(autor, doc_id)

    def nova_versao(
        self, autor: Colaborador, documento_id: UUID, nome: str, content_type: str,
        dados: BinaryIO, nota: str | None = None,
    ) -> dict[str, Any]:  # fmt: skip
        doc = self._editavel(autor, documento_id)
        if doc["tipo"] != "arquivo":
            raise Invalido("Páginas não têm arquivo.", codigo="OS_DOCUMENTO_PAGINA")
        arquivo = self._gravar_arquivo(nome, content_type, dados)
        numero = self._repo.adicionar_versao(
            documento_id, {**arquivo, "nota": (nota or "").strip()[:500] or None,
                           "enviado_por": autor.id},
        )  # fmt: skip
        self._registrar(autor, documento_id, f"{autor.nome} enviou a versão {numero}.")
        if doc["criado_por"] and doc["criado_por"] != autor.id:
            self._notificacoes.notificar(
                doc["criado_por"], "documento_versao",
                f"{autor.nome} enviou a versão {numero} de “{doc['titulo']}”.",
                f"/documentos/{documento_id}", autor.id,
            )  # fmt: skip
        return self.obter(autor, documento_id)

    def atualizar(
        self, autor: Colaborador, documento_id: UUID, campos: dict[str, Any]
    ) -> dict[str, Any]:
        antes = self._editavel(autor, documento_id)
        limpo = self._validar(campos)
        if "restrito" in limpo and not (autor.admin or antes["criado_por"] == autor.id):
            raise Proibido(
                "Só quem criou ou um administrador muda o acesso.", codigo="OS_DOC_RESTRITO"
            )
        if antes["tipo"] != "pagina":
            limpo.pop("conteudo", None)
        mudou = {k: v for k, v in limpo.items() if antes.get(k) != v}
        if not mudou:
            return self.obter(autor, documento_id)
        self._repo.atualizar(documento_id, {**mudou, "atualizado_por": autor.id})
        texto = (
            f"{autor.nome} editou a página." if set(mudou) == {"conteudo"}
            else f"{autor.nome} atualizou os dados do documento."
        )  # fmt: skip
        self._registrar(autor, documento_id, texto)
        return self.obter(autor, documento_id)

    def remover(self, autor: Colaborador, documento_id: UUID) -> None:
        doc = self._editavel(autor, documento_id)
        if not (autor.admin or doc["criado_por"] == autor.id):
            raise Proibido(
                "Só quem criou ou um administrador exclui o documento.", codigo="OS_DOC_REMOVER"
            )
        for caminho in set(self._repo.remover(documento_id)):
            if not self._repo.caminho_em_uso(caminho):
                self._storage.apagar(BUCKET, caminho)
        nome = "um documento restrito" if doc["restrito"] else f"“{doc['titulo']}”"
        self._registrar(autor, documento_id, f"{autor.nome} excluiu {nome}.")

    # ------------------------------------------------------------------ avisos
    def avisar_validades(self) -> int:
        """Worker: avisa quem criou (e os administradores) 30 dias antes e quando vence."""
        hoje = self._hoje()
        docs = self._repo.vencendo(hoje + timedelta(days=AVISO_VALIDADE_DIAS))
        if not docs:
            return 0
        admins = [
            c.id for c in map(colaborador_de, self._colaboradores.listar()) if c.ativo and c.admin
        ]
        enviados = 0
        for d in docs:
            venceu = d["validade"] < hoje
            fase = "vencido" if venceu else ("hoje" if d["validade"] == hoje else "proximo")
            quando = d["validade"].strftime("%d/%m/%Y")
            texto = (
                f"“{d['titulo']}” venceu em {quando}." if venceu
                else f"“{d['titulo']}” vence {'hoje' if fase == 'hoje' else f'em {quando}'}."
            )  # fmt: skip
            destinos = {*admins, *([d["criado_por"]] if d["criado_por"] else [])}
            for col_id in destinos:
                if self._notificacoes.notificar(
                    col_id, "documento_validade", texto, f"/documentos/{d['id']}", None,
                    f"doc:{d['id']}:{d['validade'].isoformat()}:{fase}",
                ):  # fmt: skip
                    enviados += 1
        return enviados
