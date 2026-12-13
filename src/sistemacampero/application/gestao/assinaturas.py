"""Serrano OS: assinaturas dos clientes, cobranças automáticas no financeiro e indicadores."""

from __future__ import annotations

from collections.abc import Callable
from datetime import date, timedelta
from typing import Any, Protocol
from uuid import UUID

from sistemacampero.application.gestao.colaboradores import (
    RepositorioColaboradores,
    RepositorioHistorico,
    colaborador_de,
)
from sistemacampero.application.gestao.financeiro import brl
from sistemacampero.application.gestao.tarefas import RepositorioTarefas
from sistemacampero.domain.errors import Invalido, NaoEncontrado
from sistemacampero.domain.gestao.acesso import Colaborador, Modulo, Nivel
from sistemacampero.domain.gestao.assinaturas import (
    ROTULO_CICLO,
    Ciclo,
    StatusAssinatura,
    proxima_cobranca,
)
from sistemacampero.domain.gestao.financeiro import Forma
from sistemacampero.domain.gestao.tempo import hoje_local

# Cobrança entra no financeiro alguns dias antes do vencimento, para aparecer em "a receber".
ANTECEDENCIA_DIAS = 10


class RepositorioAssinaturas(Protocol):
    def listar(
        self, *, status: str | None = None, conta_id: UUID | None = None,
        busca: str | None = None,
    ) -> list[dict[str, Any]]: ...  # fmt: skip
    def obter(self, assinatura_id: UUID) -> dict[str, Any] | None: ...
    def conta_existe(self, conta_id: UUID) -> bool: ...
    def criar(self, campos: dict[str, Any]) -> UUID: ...
    def atualizar(self, assinatura_id: UUID, campos: dict[str, Any]) -> None: ...
    def categoria_assinaturas(self) -> UUID | None: ...
    def para_cobrar(self, ate: date) -> list[dict[str, Any]]: ...
    def registrar_cobranca(
        self, assinatura_id: UUID, lancamento: dict[str, Any], proxima: date | None
    ) -> UUID | None: ...
    def cobrancas(self, assinatura_id: UUID) -> list[dict[str, Any]]: ...
    def produto(self, organizacao_id: UUID) -> dict[str, Any] | None: ...
    def resumo(self, hoje: date) -> dict[str, Any]: ...
    def para_avisar(self, hoje: date) -> list[dict[str, Any]]: ...


_ROTULO = {
    "plano": "plano", "valor_centavos": "valor", "ciclo": "ciclo", "inicio": "início",
    "proxima_cobranca": "próxima cobrança", "fim": "fim do contrato", "maquinas": "máquinas",
    "forma": "forma de pagamento", "responsavel_id": "responsável", "observacao": "observação",
}  # fmt: skip
_VERBO = {
    StatusAssinatura.TESTE: "colocou em teste",
    StatusAssinatura.ATIVA: "ativou",
    StatusAssinatura.PAUSADA: "pausou",
    StatusAssinatura.CANCELADA: "cancelou",
}


def primeira_cobranca(inicio: date, ciclo: Ciclo, hoje: date) -> date:
    """Primeira cobrança no ritmo do contrato.

    Contrato recente (até 30 dias) cobra desde o início; contrato antigo, cadastrado agora, começa
    na próxima data, para não duplicar o que já foi cobrado fora do OS.
    """
    if inicio >= hoje - timedelta(days=30):
        return inicio
    data = inicio
    while data < hoje:
        data = proxima_cobranca(data, ciclo, inicio.day)
    return data


class ServicoAssinaturas:
    def __init__(
        self,
        repo: RepositorioAssinaturas,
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

    def _registrar(self, autor: Colaborador | None, entidade: str, ident: UUID, texto: str) -> None:
        self._historico.registrar(
            entidade, str(ident), "mudanca", texto, {}, autor.id if autor else None
        )

    def _ass(self, assinatura_id: UUID) -> dict[str, Any]:
        ass = self._repo.obter(assinatura_id)
        if ass is None:
            raise NaoEncontrado("Assinatura não encontrada.", codigo="OS_ASSINATURA_INEXISTENTE")
        return ass

    def _validar(self, campos: dict[str, Any]) -> dict[str, Any]:
        limpo: dict[str, Any] = {
            k: (v.strip() or None) if isinstance(v, str) else v for k, v in campos.items()
        }
        if "plano" in limpo and (not limpo["plano"] or len(limpo["plano"]) < 2):
            raise Invalido("Informe o plano.", codigo="OS_PLANO")
        if "valor_centavos" in limpo and (
            limpo["valor_centavos"] is None or limpo["valor_centavos"] < 0
        ):
            raise Invalido("Informe o valor da assinatura.", codigo="OS_VALOR")
        for chave, enum in (("ciclo", Ciclo), ("status", StatusAssinatura), ("forma", Forma)):
            if limpo.get(chave) is not None:
                limpo[chave] = str(enum(limpo[chave]))
        return limpo

    def _conferir_datas(self, ass: dict[str, Any]) -> None:
        if ass.get("fim") and ass.get("inicio") and ass["fim"] < ass["inicio"]:
            raise Invalido("O fim do contrato é antes do início.", codigo="OS_DATAS")

    # ------------------------------------------------------------------ leitura
    def listar(
        self, quem: Colaborador, *, status: str | None = None, conta_id: UUID | None = None,
        busca: str | None = None,
    ) -> list[dict[str, Any]]:  # fmt: skip
        quem.exigir(Modulo.ASSINATURAS, Nivel.LER)
        return self._repo.listar(
            status=status, conta_id=conta_id, busca=(busca or "").strip() or None
        )

    def obter(self, quem: Colaborador, assinatura_id: UUID) -> dict[str, Any]:
        quem.exigir(Modulo.ASSINATURAS, Nivel.LER)
        ass = self._ass(assinatura_id)
        ass["cobrancas"] = (
            self._repo.cobrancas(assinatura_id) if quem.pode(Modulo.FINANCEIRO, Nivel.LER) else []
        )
        ass["produto"] = (
            self._repo.produto(ass["organizacao_id"]) if ass["organizacao_id"] else None
        )
        return ass

    def resumo(self, quem: Colaborador) -> dict[str, Any]:
        quem.exigir(Modulo.ASSINATURAS, Nivel.LER)
        return self._repo.resumo(self._hoje())

    # ------------------------------------------------------------------ escrita
    def criar(self, autor: Colaborador, campos: dict[str, Any]) -> dict[str, Any]:
        autor.exigir(Modulo.ASSINATURAS, Nivel.EDITAR)
        limpo = self._validar(campos)
        if not self._repo.conta_existe(limpo["conta_id"]):
            raise NaoEncontrado("Cliente não encontrado.", codigo="OS_CONTA_INEXISTENTE")
        limpo.setdefault("ciclo", str(Ciclo.MENSAL))
        status = StatusAssinatura(limpo.get("status") or StatusAssinatura.ATIVA)
        if status is StatusAssinatura.CANCELADA:
            raise Invalido("Uma assinatura nova não pode começar cancelada.", codigo="OS_STATUS")
        limpo["status"] = str(status)
        self._conferir_datas(limpo)
        if status is StatusAssinatura.ATIVA and not limpo.get("proxima_cobranca"):
            limpo["proxima_cobranca"] = primeira_cobranca(
                limpo["inicio"], Ciclo(limpo["ciclo"]), self._hoje()
            )
        ass_id = self._repo.criar({**limpo, "criado_por": autor.id})
        ass = self._ass(ass_id)
        texto = (
            f"{autor.nome} cadastrou a assinatura {ass['plano']}"
            f" ({brl(ass['valor_centavos'])} {ROTULO_CICLO[Ciclo(ass['ciclo'])]})."
        )
        self._registrar(autor, "assinatura", ass_id, texto)
        self._registrar(autor, "conta", ass["conta_id"], texto)
        return ass

    def atualizar(
        self, autor: Colaborador, assinatura_id: UUID, campos: dict[str, Any]
    ) -> dict[str, Any]:
        autor.exigir(Modulo.ASSINATURAS, Nivel.EDITAR)
        antes = self._ass(assinatura_id)
        limpo = self._validar(campos)
        limpo.pop("conta_id", None)
        status_antes = StatusAssinatura(antes["status"])
        status = StatusAssinatura(limpo.get("status") or status_antes)
        limpo["status"] = str(status)
        if status is StatusAssinatura.CANCELADA:
            limpo["cancelada_em"] = antes["cancelada_em"] or self._hoje()
        else:
            limpo["cancelada_em"] = None
            limpo["motivo_cancelamento"] = None
        if status in (StatusAssinatura.CANCELADA, StatusAssinatura.PAUSADA):
            limpo["proxima_cobranca"] = None
        elif status is StatusAssinatura.ATIVA and not (
            limpo.get("proxima_cobranca") or antes["proxima_cobranca"]
        ):
            inicio = limpo.get("inicio") or antes["inicio"]
            ciclo = Ciclo(limpo.get("ciclo") or antes["ciclo"])
            limpo["proxima_cobranca"] = primeira_cobranca(inicio, ciclo, self._hoje())
        self._conferir_datas({**antes, **limpo})
        mudou = {k: v for k, v in limpo.items() if antes.get(k) != v}
        if not mudou:
            return antes
        self._repo.atualizar(assinatura_id, mudou)
        depois = self._ass(assinatura_id)
        if status != status_antes:
            verbo = _VERBO[status]
            if status is StatusAssinatura.ATIVA and status_antes is not StatusAssinatura.TESTE:
                verbo = "reativou"
            texto = f"{autor.nome} {verbo} a assinatura {depois['plano']}"
            if status is StatusAssinatura.CANCELADA and depois["motivo_cancelamento"]:
                texto += f": {depois['motivo_cancelamento']}"
            texto += "."
            self._registrar(autor, "assinatura", assinatura_id, texto)
            self._registrar(autor, "conta", depois["conta_id"], texto)
        else:
            nomes = [_ROTULO[k] for k in mudou if k in _ROTULO]
            if nomes:
                self._registrar(
                    autor, "assinatura", assinatura_id, f"{autor.nome} alterou {', '.join(nomes)}."
                )
        return depois

    # ------------------------------------------------------------------ worker
    def gerar_cobrancas(self) -> int:
        """Lança no financeiro as cobranças das assinaturas ativas que vencem nos próximos dias."""
        hoje = self._hoje()
        limite = hoje + timedelta(days=ANTECEDENCIA_DIAS)
        categoria = self._repo.categoria_assinaturas()
        criadas = 0
        for ass in self._repo.para_cobrar(limite):
            ciclo = Ciclo(ass["ciclo"])
            venc: date | None = ass["proxima_cobranca"]
            while (
                venc is not None and venc <= limite and (ass["fim"] is None or venc <= ass["fim"])
            ):
                seguinte: date | None = proxima_cobranca(venc, ciclo, ass["inicio"].day)
                if ass["fim"] is not None and seguinte is not None and seguinte > ass["fim"]:
                    seguinte = None
                lanc = {
                    "tipo": "receita",
                    "descricao": f"Assinatura {ass['plano']} · {ass['conta_nome']}",
                    "valor_centavos": ass["valor_centavos"],
                    "vencimento": venc,
                    "status": "pendente",
                    "categoria_id": categoria,
                    "conta_id": ass["conta_id"],
                    "forma": ass["forma"],
                    "assinatura_id": ass["id"],
                    "criado_por": ass["criado_por"],
                }
                novo = self._repo.registrar_cobranca(ass["id"], lanc, seguinte)
                if novo is not None:
                    criadas += 1
                    self._registrar(
                        None, "lancamento", novo,
                        f"Gerado pela assinatura {ass['plano']}"
                        f" (vence {venc.strftime('%d/%m/%Y')}).",
                    )  # fmt: skip
                venc = seguinte
        return criadas

    def avisar(self) -> int:
        """Renovação em 30 dias, teste acabando e cobrança atrasada: avisa o responsável."""
        hoje = self._hoje()
        editores = [
            col
            for linha in self._colaboradores.listar()
            if (col := colaborador_de(linha)).ativo and col.pode(Modulo.ASSINATURAS, Nivel.EDITAR)
        ]
        enviados = 0
        for ass in self._repo.para_avisar(hoje):
            avisos: list[tuple[str, str]] = []
            nome = f"{ass['conta_nome']} ({ass['plano']})"
            if (
                ass["status"] == "ativa"
                and ass["fim"]
                and hoje <= ass["fim"] <= hoje + timedelta(30)
            ):
                avisos.append((
                    f"Contrato de {nome} termina em {ass['fim'].strftime('%d/%m')}:"
                    " hora de renovar.",
                    f"ass-renovar:{ass['id']}:{ass['fim'].isoformat()}",
                ))  # fmt: skip
            if ass["status"] == "teste" and ass["fim"]:
                avisos.append((
                    f"O teste de {nome} acaba em {ass['fim'].strftime('%d/%m')}.",
                    f"ass-teste:{ass['id']}:{ass['fim'].isoformat()}",
                ))  # fmt: skip
            if ass["atraso_desde"]:
                avisos.append((
                    f"{nome} está com cobrança atrasada desde"
                    f" {ass['atraso_desde'].strftime('%d/%m')}.",
                    f"ass-atraso:{ass['id']}:{ass['atraso_desde'].isoformat()}",
                ))  # fmt: skip
            destino = [c for c in editores if c.id == ass["responsavel_id"]] or editores
            for texto, chave in avisos:
                for col in destino:
                    if self._notificacoes.notificar(
                        col.id, "assinatura", texto, f"/assinaturas?a={ass['id']}", None, chave
                    ):
                        enviados += 1
        return enviados
