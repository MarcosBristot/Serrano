"""Serrano OS: contas a pagar e a receber, categorias, resumo do mês e avisos de vencimento."""

from __future__ import annotations

from collections.abc import Callable
from datetime import date
from typing import Any, Protocol
from uuid import UUID

from sistemacampero.application.gestao.colaboradores import (
    RepositorioColaboradores,
    RepositorioHistorico,
    colaborador_de,
)
from sistemacampero.application.gestao.tarefas import RepositorioTarefas
from sistemacampero.domain.errors import Invalido, NaoEncontrado
from sistemacampero.domain.gestao.acesso import Colaborador, Modulo, Nivel
from sistemacampero.domain.gestao.financeiro import (
    Forma,
    RecorrenciaFin,
    StatusLancamento,
    TipoLancamento,
    mes_de,
    proximo_vencimento,
)
from sistemacampero.domain.gestao.tempo import hoje_local


class RepositorioFinanceiro(Protocol):
    def categorias(self) -> list[dict[str, Any]]: ...
    def obter_categoria(self, categoria_id: UUID) -> dict[str, Any] | None: ...
    def salvar_categoria(
        self, categoria_id: UUID | None, nome: str, tipo: str, ativo: bool
    ) -> dict[str, Any]: ...
    def listar(
        self, *, de: date | None = None, ate: date | None = None, tipo: str | None = None,
        status: str | None = None, categoria_id: UUID | None = None,
        conta_id: UUID | None = None, busca: str | None = None, atrasados: bool = False,
    ) -> list[dict[str, Any]]: ...  # fmt: skip
    def obter(self, lancamento_id: UUID) -> dict[str, Any] | None: ...
    def criar(self, campos: dict[str, Any]) -> UUID: ...
    def atualizar(self, lancamento_id: UUID, campos: dict[str, Any]) -> None: ...
    def remover(self, lancamento_id: UUID) -> None: ...
    def existe_proximo(self, origem_id: UUID, vencimento: date) -> bool: ...
    def resumo(self, de: date, ate: date) -> dict[str, Any]: ...
    def vencendo_hoje(self, hoje: date) -> list[dict[str, Any]]: ...


def brl(centavos: int) -> str:
    inteiro, cents = divmod(int(centavos), 100)
    return f"R$ {inteiro:,}".replace(",", ".") + f",{cents:02d}"


_ROTULO = {
    "descricao": "descrição", "valor_centavos": "valor", "vencimento": "vencimento",
    "categoria_id": "categoria", "conta_id": "cliente", "forma": "forma de pagamento",
    "recorrencia": "recorrência", "observacao": "observação", "tipo": "tipo",
}  # fmt: skip


class ServicoFinanceiro:
    def __init__(
        self,
        repo: RepositorioFinanceiro,
        colaboradores: RepositorioColaboradores,
        historico: RepositorioHistorico,
        notificacoes: RepositorioTarefas,
        hoje: Callable[[], date] = hoje_local,
    ) -> None:
        self._repo = repo
        self._colaboradores = colaboradores
        self._historico = historico
        self._notificacoes = notificacoes
        self._hoje = hoje

    def _registrar(
        self, autor: Colaborador | None, lanc_id: UUID, texto: str,
        dados: dict[str, Any] | None = None,
    ) -> None:  # fmt: skip
        self._historico.registrar(
            "lancamento", str(lanc_id), "mudanca", texto, dados or {}, autor.id if autor else None
        )

    def _lanc(self, lancamento_id: UUID) -> dict[str, Any]:
        lanc = self._repo.obter(lancamento_id)
        if lanc is None:
            raise NaoEncontrado("Lançamento não encontrado.", codigo="OS_LANCAMENTO_INEXISTENTE")
        return lanc

    def _validar(self, campos: dict[str, Any], tipo: str) -> dict[str, Any]:
        limpo: dict[str, Any] = {
            k: (v.strip() or None) if isinstance(v, str) else v for k, v in campos.items()
        }
        if "descricao" in limpo and (not limpo["descricao"] or len(limpo["descricao"]) < 2):
            raise Invalido("Descreva o lançamento.", codigo="OS_DESCRICAO")
        if "valor_centavos" in limpo and (limpo["valor_centavos"] or 0) <= 0:
            raise Invalido("O valor precisa ser maior que zero.", codigo="OS_VALOR")
        for chave, enum in (("forma", Forma), ("recorrencia", RecorrenciaFin)):
            if limpo.get(chave) is not None:
                limpo[chave] = str(enum(limpo[chave]))
        if limpo.get("categoria_id") is not None:
            cat = self._repo.obter_categoria(limpo["categoria_id"])
            if cat is None or cat["tipo"] != tipo:
                raise Invalido("Categoria não é deste tipo de lançamento.", codigo="OS_CATEGORIA")
        return limpo

    # ------------------------------------------------------------------ categorias
    def categorias(self, quem: Colaborador) -> list[dict[str, Any]]:
        quem.exigir(Modulo.FINANCEIRO, Nivel.LER)
        return self._repo.categorias()

    def salvar_categoria(
        self, autor: Colaborador, categoria_id: UUID | None, nome: str, tipo: str, ativo: bool
    ) -> dict[str, Any]:
        autor.exigir(Modulo.FINANCEIRO, Nivel.EDITAR)
        nome = nome.strip()
        if len(nome) < 2:
            raise Invalido("Dê um nome à categoria.", codigo="OS_NOME")
        return self._repo.salvar_categoria(categoria_id, nome, str(TipoLancamento(tipo)), ativo)

    # ------------------------------------------------------------------ lançamentos
    def listar(
        self, quem: Colaborador, *, ano: int | None = None, mes: int | None = None,
        tipo: str | None = None, status: str | None = None, categoria_id: UUID | None = None,
        conta_id: UUID | None = None, busca: str | None = None, atrasados: bool = False,
    ) -> list[dict[str, Any]]:  # fmt: skip
        quem.exigir(Modulo.FINANCEIRO, Nivel.LER)
        de = ate = None
        if ano and mes and not atrasados:
            de, ate = mes_de(ano, mes)
        return self._repo.listar(
            de=de, ate=ate, tipo=tipo, status=status, categoria_id=categoria_id,
            conta_id=conta_id, busca=(busca or "").strip() or None, atrasados=atrasados,
        )  # fmt: skip

    def obter(self, quem: Colaborador, lancamento_id: UUID) -> dict[str, Any]:
        quem.exigir(Modulo.FINANCEIRO, Nivel.LER)
        return self._lanc(lancamento_id)

    def criar(self, autor: Colaborador, campos: dict[str, Any]) -> dict[str, Any]:
        autor.exigir(Modulo.FINANCEIRO, Nivel.EDITAR)
        tipo = str(TipoLancamento(campos["tipo"]))
        limpo = self._validar(campos, tipo)
        limpo["tipo"] = tipo
        if limpo.get("pago_em"):
            limpo["status"] = str(StatusLancamento.PAGO)
        else:
            limpo.pop("pago_em", None)
            limpo["status"] = str(StatusLancamento.PENDENTE)
        lanc_id = self._repo.criar({**limpo, "criado_por": autor.id})
        lanc = self._lanc(lanc_id)
        self._registrar(
            autor, lanc_id,
            f"{autor.nome} lançou {'a receita' if tipo == 'receita' else 'a despesa'}"
            f" de {brl(lanc['valor_centavos'])}.",
        )  # fmt: skip
        if lanc["status"] == StatusLancamento.PAGO:
            self._repetir(autor, lanc)
        return lanc

    def atualizar(
        self, autor: Colaborador, lancamento_id: UUID, campos: dict[str, Any]
    ) -> dict[str, Any]:
        autor.exigir(Modulo.FINANCEIRO, Nivel.EDITAR)
        antes = self._lanc(lancamento_id)
        tipo = str(TipoLancamento(campos.get("tipo") or antes["tipo"]))
        limpo = self._validar(campos, tipo)
        status_antes = StatusLancamento(antes["status"])
        status = StatusLancamento(limpo.get("status") or status_antes)
        if status is StatusLancamento.PAGO:
            limpo["pago_em"] = limpo.get("pago_em") or antes["pago_em"] or self._hoje()
        else:
            limpo["pago_em"] = None
        limpo["status"] = str(status)
        mudou = {k: v for k, v in limpo.items() if antes.get(k) != v}
        if not mudou:
            return antes
        self._repo.atualizar(lancamento_id, mudou)
        depois = self._lanc(lancamento_id)
        if status != status_antes:
            verbo = {
                StatusLancamento.PAGO: "recebido" if tipo == "receita" else "pago",
                StatusLancamento.PENDENTE: "pendente",
                StatusLancamento.CANCELADO: "cancelado",
            }[status]
            self._registrar(autor, lancamento_id, f"{autor.nome} marcou como {verbo}.")
            if status is StatusLancamento.PAGO:
                self._repetir(autor, depois)
        else:
            nomes = [_ROTULO[k] for k in mudou if k in _ROTULO]
            if nomes:
                self._registrar(autor, lancamento_id, f"{autor.nome} alterou {', '.join(nomes)}.")
        return depois

    def _repetir(self, autor: Colaborador, lanc: dict[str, Any]) -> None:
        """Recorrente pago: cria o do próximo período (uma vez só)."""
        if not lanc["recorrencia"]:
            return
        origem = lanc["origem_id"] or lanc["id"]
        dia = None
        if lanc["origem_id"]:
            primeiro = self._repo.obter(lanc["origem_id"])
            dia = primeiro["vencimento"].day if primeiro else None
        venc = proximo_vencimento(RecorrenciaFin(lanc["recorrencia"]), lanc["vencimento"], dia)
        if self._repo.existe_proximo(origem, venc):
            return
        campos = {
            k: lanc[k]
            for k in (
                "tipo", "descricao", "valor_centavos", "categoria_id", "conta_id", "forma",
                "recorrencia", "observacao",
            )
        }  # fmt: skip
        novo = self._repo.criar(
            {**campos, "vencimento": venc, "status": "pendente", "origem_id": origem,
             "criado_por": lanc["criado_por"]}
        )  # fmt: skip
        self._registrar(
            autor, novo, f"Criado automaticamente (recorrente) para {venc.strftime('%d/%m/%Y')}."
        )

    def remover(self, autor: Colaborador, lancamento_id: UUID) -> None:
        autor.exigir(Modulo.FINANCEIRO, Nivel.EDITAR)
        self._lanc(lancamento_id)
        self._repo.remover(lancamento_id)

    def resumo(self, quem: Colaborador, ano: int, mes: int) -> dict[str, Any]:
        quem.exigir(Modulo.FINANCEIRO, Nivel.LER)
        de, ate = mes_de(ano, mes)
        return self._repo.resumo(de, ate)

    # ------------------------------------------------------------------ avisos
    def avisar_vencimentos(self) -> int:
        """Worker: um aviso por dia a quem edita o financeiro sobre contas vencendo ou atrasadas."""
        hoje = self._hoje()
        itens = self._repo.vencendo_hoje(hoje)
        if not itens:
            return 0
        pagar = sum(i["valor_centavos"] for i in itens if i["tipo"] == "despesa")
        receber = sum(i["valor_centavos"] for i in itens if i["tipo"] == "receita")
        atrasados = sum(1 for i in itens if i["vencimento"] < hoje)
        partes = []
        if pagar:
            partes.append(f"{brl(pagar)} a pagar")
        if receber:
            partes.append(f"{brl(receber)} a receber")
        texto = (
            f"{len(itens)} lançamento(s) vencendo hoje ou atrasados"
            f"{f' ({atrasados} em atraso)' if atrasados else ''}: {' e '.join(partes)}."
        )
        enviados = 0
        for linha in self._colaboradores.listar():
            col = colaborador_de(linha)
            if not (col.ativo and col.pode(Modulo.FINANCEIRO, Nivel.EDITAR)):
                continue
            if self._notificacoes.notificar(
                col.id, "financeiro_vencimento", texto, "/financeiro?vencidos=1", None,
                f"fin:{hoje.isoformat()}",
            ):  # fmt: skip
                enviados += 1
        return enviados
