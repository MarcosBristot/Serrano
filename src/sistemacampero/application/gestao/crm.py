"""Serrano OS: clientes (contas e pessoas), funil comercial e automações de entrada de leads."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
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
from sistemacampero.domain.gestao.crm import (
    PROBABILIDADE,
    ROTULO_ETAPA,
    Estagio,
    Etapa,
    estagio_apos_etapa,
    normalizar_documento,
    normalizar_uf,
)
from sistemacampero.domain.gestao.tempo import hoje_local


class RepositorioCrm(Protocol):
    def listar_contas(
        self, estagio: str | None, busca: str | None, responsavel_id: UUID | None
    ) -> list[dict[str, Any]]: ...
    def obter_conta(self, conta_id: UUID) -> dict[str, Any] | None: ...
    def criar_conta(self, campos: dict[str, Any]) -> UUID: ...
    def atualizar_conta(self, conta_id: UUID, campos: dict[str, Any]) -> None: ...
    def pessoas(self, conta_id: UUID) -> list[dict[str, Any]]: ...
    def obter_pessoa(self, pessoa_id: UUID) -> dict[str, Any] | None: ...
    def criar_pessoa(self, conta_id: UUID, campos: dict[str, Any]) -> dict[str, Any]: ...
    def atualizar_pessoa(self, pessoa_id: UUID, campos: dict[str, Any]) -> dict[str, Any]: ...
    def remover_pessoa(self, pessoa_id: UUID) -> None: ...
    def listar_oportunidades(
        self, conta_id: UUID | None = None, fechadas_dias: int = 60
    ) -> list[dict[str, Any]]: ...
    def obter_oportunidade(self, oportunidade_id: UUID) -> dict[str, Any] | None: ...
    def criar_oportunidade(self, campos: dict[str, Any]) -> UUID: ...
    def atualizar_oportunidade(self, oportunidade_id: UUID, campos: dict[str, Any]) -> None: ...
    def remover_oportunidade(self, oportunidade_id: UUID) -> None: ...
    def planos(self) -> list[dict[str, Any]]: ...
    def organizacoes_produto(self, org: UUID | None = None) -> list[dict[str, Any]]: ...
    def importar_contatos_site(self) -> list[dict[str, Any]]: ...
    def importar_pedidos_plano(self) -> list[dict[str, Any]]: ...
    def resumo_comercial(self) -> dict[str, Any]: ...


_ROTULO_CAMPO = {
    "nome": "nome", "documento": "documento", "email": "e-mail", "telefone": "telefone",
    "cidade": "cidade", "uf": "UF", "hectares": "hectares", "maquinas": "máquinas",
    "marcas": "marcas", "estagio": "estágio", "origem": "origem",
    "observacoes": "observações", "responsavel_id": "responsável",
    "organizacao_id": "organização do app", "titulo": "título", "etapa": "etapa",
    "plano_codigo": "plano", "ciclo": "ciclo", "valor_mensal_centavos": "valor mensal",
    "previsao_fechamento": "previsão de fechamento", "motivo_perda": "motivo da perda",
}  # fmt: skip


def _texto_ou_none(valor: Any) -> Any:
    if isinstance(valor, str):
        valor = valor.strip()
        return valor or None
    return valor


def _mudancas(antes: dict[str, Any], campos: dict[str, Any]) -> dict[str, list[Any]]:
    return {k: [_json(antes.get(k)), _json(v)] for k, v in campos.items() if antes.get(k) != v}


def _json(valor: Any) -> Any:
    if isinstance(valor, UUID | datetime):
        return str(valor)
    if hasattr(valor, "isoformat"):
        return valor.isoformat()
    return valor


class ServicoCrm:
    def __init__(
        self,
        repo: RepositorioCrm,
        colaboradores: RepositorioColaboradores,
        historico: RepositorioHistorico,
        tarefas: RepositorioTarefas | None = None,
        hoje: Callable[[], date] = hoje_local,
    ) -> None:
        self._repo = repo
        self._colaboradores = colaboradores
        self._historico = historico
        self._tarefas = tarefas
        self._hoje = hoje

    # ------------------------------------------------------------------ apoio
    def _registrar(
        self, entidade: str, entidade_id: UUID, tipo: str, texto: str,
        dados: dict[str, Any] | None = None, autor: Colaborador | None = None,
    ) -> None:  # fmt: skip
        self._historico.registrar(
            entidade, str(entidade_id), tipo, texto[:5000], dados or {}, autor.id if autor else None
        )

    def _validar_responsavel(self, responsavel_id: UUID | None) -> None:
        if responsavel_id is None:
            return
        linha = self._colaboradores.obter(responsavel_id)
        if linha is None or not linha["ativo"]:
            raise Invalido("Responsável não é um colaborador ativo.", codigo="OS_RESPONSAVEL")

    def _limpar_conta(self, campos: dict[str, Any]) -> dict[str, Any]:
        limpo = {k: _texto_ou_none(v) for k, v in campos.items()}
        if "nome" in limpo and not limpo["nome"]:
            raise Invalido("Informe o nome da conta.", codigo="OS_NOME")
        if "documento" in limpo:
            limpo["documento"] = normalizar_documento(limpo["documento"])
        if "uf" in limpo:
            limpo["uf"] = normalizar_uf(limpo["uf"])
        if "email" in limpo and limpo["email"]:
            limpo["email"] = str(limpo["email"]).lower()
        if "marcas" in limpo:
            limpo["marcas"] = sorted({m.strip() for m in (limpo["marcas"] or []) if m.strip()})
        if "estagio" in limpo:
            limpo["estagio"] = str(Estagio(limpo["estagio"]))
        self._validar_responsavel(limpo.get("responsavel_id"))
        return limpo

    # ------------------------------------------------------------------ contas
    def listar_contas(
        self, quem: Colaborador, estagio: str | None, busca: str | None,
        responsavel_id: UUID | None,
    ) -> list[dict[str, Any]]:  # fmt: skip
        quem.exigir(Modulo.CLIENTES, Nivel.LER)
        if estagio:
            estagio = str(Estagio(estagio))
        return self._repo.listar_contas(estagio, _texto_ou_none(busca), responsavel_id)

    def _conta(self, conta_id: UUID) -> dict[str, Any]:
        conta = self._repo.obter_conta(conta_id)
        if conta is None:
            raise NaoEncontrado("Conta não encontrada.", codigo="OS_CONTA_INEXISTENTE")
        return conta

    def ficha(self, quem: Colaborador, conta_id: UUID) -> dict[str, Any]:
        """Tudo da conta numa tela: dados, pessoas, oportunidades e uso do app."""
        quem.exigir(Modulo.CLIENTES, Nivel.LER)
        conta = self._conta(conta_id)
        produto = None
        if conta["organizacao_id"]:
            linhas = self._repo.organizacoes_produto(conta["organizacao_id"])
            produto = linhas[0] if linhas else None
        return {
            **conta,
            "pessoas": self._repo.pessoas(conta_id),
            "oportunidades": (
                self._repo.listar_oportunidades(conta_id=conta_id)
                if quem.pode(Modulo.COMERCIAL, Nivel.LER)
                else []
            ),
            "produto": produto,
        }

    def criar_conta(self, autor: Colaborador, campos: dict[str, Any]) -> dict[str, Any]:
        autor.exigir(Modulo.CLIENTES, Nivel.EDITAR)
        limpo = self._limpar_conta(campos)
        limpo["responsavel_id"] = limpo.get("responsavel_id") or autor.id
        conta_id = self._repo.criar_conta({**limpo, "criado_por": autor.id})
        self._registrar("conta", conta_id, "mudanca", f"{autor.nome} cadastrou a conta.", {}, autor)
        return self._conta(conta_id)

    def atualizar_conta(
        self, autor: Colaborador, conta_id: UUID, campos: dict[str, Any]
    ) -> dict[str, Any]:
        autor.exigir(Modulo.CLIENTES, Nivel.EDITAR)
        antes = self._conta(conta_id)
        limpo = self._limpar_conta(campos)
        mudou = _mudancas(antes, limpo)
        if not mudou:
            return antes
        self._repo.atualizar_conta(conta_id, {k: limpo[k] for k in mudou})
        rotulos = ", ".join(_ROTULO_CAMPO.get(k, k) for k in mudou)
        self._registrar(
            "conta", conta_id, "mudanca", f"{autor.nome} alterou {rotulos}.", mudou, autor
        )
        return self._conta(conta_id)

    # ------------------------------------------------------------------ pessoas
    def criar_pessoa(
        self, autor: Colaborador, conta_id: UUID, campos: dict[str, Any]
    ) -> dict[str, Any]:
        autor.exigir(Modulo.CLIENTES, Nivel.EDITAR)
        self._conta(conta_id)
        limpo = {k: _texto_ou_none(v) for k, v in campos.items()}
        pessoa = self._repo.criar_pessoa(conta_id, limpo)
        self._registrar(
            "conta", conta_id, "mudanca", f"{autor.nome} adicionou o contato {pessoa['nome']}.",
            {}, autor,
        )  # fmt: skip
        return pessoa

    def _pessoa(self, pessoa_id: UUID) -> dict[str, Any]:
        pessoa = self._repo.obter_pessoa(pessoa_id)
        if pessoa is None:
            raise NaoEncontrado("Contato não encontrado.", codigo="OS_PESSOA_INEXISTENTE")
        return pessoa

    def atualizar_pessoa(
        self, autor: Colaborador, pessoa_id: UUID, campos: dict[str, Any]
    ) -> dict[str, Any]:
        autor.exigir(Modulo.CLIENTES, Nivel.EDITAR)
        self._pessoa(pessoa_id)
        return self._repo.atualizar_pessoa(
            pessoa_id, {k: _texto_ou_none(v) for k, v in campos.items()}
        )

    def remover_pessoa(self, autor: Colaborador, pessoa_id: UUID) -> None:
        autor.exigir(Modulo.CLIENTES, Nivel.EDITAR)
        pessoa = self._pessoa(pessoa_id)
        self._repo.remover_pessoa(pessoa_id)
        self._registrar(
            "conta", pessoa["conta_id"], "mudanca",
            f"{autor.nome} removeu o contato {pessoa['nome']}.", {}, autor,
        )  # fmt: skip

    # ------------------------------------------------------------------ oportunidades
    def funil(self, quem: Colaborador) -> dict[str, Any]:
        quem.exigir(Modulo.COMERCIAL, Nivel.LER)
        itens = self._repo.listar_oportunidades()
        abertas = [o for o in itens if Etapa(o["etapa"]).aberta]
        total = sum(o["valor_mensal_centavos"] or 0 for o in abertas)
        ponderado = sum(
            (o["valor_mensal_centavos"] or 0) * PROBABILIDADE[Etapa(o["etapa"])] // 100
            for o in abertas
        )
        return {
            "etapas": [
                {"etapa": str(e), "rotulo": ROTULO_ETAPA[e], "probabilidade": PROBABILIDADE[e]}
                for e in Etapa
            ],
            "oportunidades": itens,
            "total_mensal_centavos": total,
            "ponderado_mensal_centavos": ponderado,
        }

    def _oportunidade(self, oportunidade_id: UUID) -> dict[str, Any]:
        op = self._repo.obter_oportunidade(oportunidade_id)
        if op is None:
            raise NaoEncontrado(
                "Oportunidade não encontrada.", codigo="OS_OPORTUNIDADE_INEXISTENTE"
            )
        return op

    def oportunidade(self, quem: Colaborador, oportunidade_id: UUID) -> dict[str, Any]:
        quem.exigir(Modulo.COMERCIAL, Nivel.LER)
        return self._oportunidade(oportunidade_id)

    def criar_oportunidade(
        self,
        autor: Colaborador,
        campos: dict[str, Any],
        nova_conta: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Cria a oportunidade numa conta existente ou, se vier ``nova_conta``, num lead novo."""
        autor.exigir(Modulo.COMERCIAL, Nivel.EDITAR)
        limpo = {k: _texto_ou_none(v) for k, v in campos.items()}
        self._validar_responsavel(limpo.get("responsavel_id"))
        limpo["responsavel_id"] = limpo.get("responsavel_id") or autor.id
        if nova_conta is not None:
            conta = self.criar_conta(
                autor, {**nova_conta, "origem": limpo.get("origem") or "outro"}
            )
            limpo["conta_id"] = conta["id"]
        if not limpo.get("conta_id"):
            raise Invalido("Escolha a conta ou cadastre um lead novo.", codigo="OS_CONTA")
        conta = self._conta(limpo["conta_id"])
        etapa = Etapa(limpo.get("etapa") or Etapa.NOVO)
        if not etapa.aberta:
            raise Invalido("Crie a oportunidade numa etapa aberta.", codigo="OS_ETAPA")
        limpo["etapa"] = str(etapa)
        op_id = self._repo.criar_oportunidade({**limpo, "criado_por": autor.id})
        self._registrar(
            "oportunidade", op_id, "mudanca",
            f"{autor.nome} abriu a oportunidade em {ROTULO_ETAPA[etapa]}.", {}, autor,
        )  # fmt: skip
        self._registrar(
            "conta", conta["id"], "mudanca",
            f"{autor.nome} abriu a oportunidade “{limpo['titulo']}”.", {}, autor,
        )  # fmt: skip
        self._mover_conta(autor, conta, etapa)
        return self._oportunidade(op_id)

    def atualizar_oportunidade(
        self, autor: Colaborador, oportunidade_id: UUID, campos: dict[str, Any]
    ) -> dict[str, Any]:
        autor.exigir(Modulo.COMERCIAL, Nivel.EDITAR)
        antes = self._oportunidade(oportunidade_id)
        limpo = {k: _texto_ou_none(v) for k, v in campos.items()}
        if "responsavel_id" in limpo:
            self._validar_responsavel(limpo["responsavel_id"])
        etapa_antes = Etapa(antes["etapa"])
        etapa = Etapa(limpo.get("etapa") or etapa_antes)
        limpo["etapa"] = str(etapa)
        if etapa is Etapa.PERDIDA:
            motivo = limpo.get("motivo_perda") or antes["motivo_perda"]
            if not motivo:
                raise Invalido("Informe o motivo da perda.", codigo="OS_MOTIVO_PERDA")
            limpo["motivo_perda"] = motivo
        elif "motivo_perda" in limpo or antes["motivo_perda"]:
            limpo["motivo_perda"] = None
        if etapa != etapa_antes:
            limpo["fechada_em"] = None if etapa.aberta else datetime.now(UTC)
        mudou = _mudancas(antes, limpo)
        if not mudou:
            return antes
        self._repo.atualizar_oportunidade(oportunidade_id, {k: limpo[k] for k in mudou})
        if etapa != etapa_antes:
            texto = f"{autor.nome} moveu de {ROTULO_ETAPA[etapa_antes]} para {ROTULO_ETAPA[etapa]}"
            texto += f": {limpo['motivo_perda']}." if etapa is Etapa.PERDIDA else "."
        else:
            rotulos = ", ".join(_ROTULO_CAMPO.get(k, k) for k in mudou if k != "fechada_em")
            texto = f"{autor.nome} alterou {rotulos}."
        self._registrar("oportunidade", oportunidade_id, "mudanca", texto, mudou, autor)
        if etapa != etapa_antes and not etapa.aberta:
            resultado = "ganha" if etapa is Etapa.GANHA else "perdida"
            self._registrar(
                "conta", antes["conta_id"], "mudanca",
                f"Oportunidade “{antes['titulo']}” {resultado}.",
                {}, autor,
            )  # fmt: skip
        self._mover_conta(autor, self._conta(antes["conta_id"]), etapa)
        return self._oportunidade(oportunidade_id)

    def remover_oportunidade(self, autor: Colaborador, oportunidade_id: UUID) -> None:
        autor.exigir(Modulo.COMERCIAL, Nivel.EDITAR)
        op = self._oportunidade(oportunidade_id)
        self._repo.remover_oportunidade(oportunidade_id)
        self._registrar(
            "conta", op["conta_id"], "mudanca",
            f"{autor.nome} excluiu a oportunidade “{op['titulo']}”.", {}, autor,
        )  # fmt: skip

    def _mover_conta(self, autor: Colaborador, conta: dict[str, Any], etapa: Etapa) -> None:
        atual = Estagio(conta["estagio"])
        novo = estagio_apos_etapa(atual, etapa)
        if novo is atual:
            return
        self._repo.atualizar_conta(conta["id"], {"estagio": str(novo)})
        rotulo = {"cliente": "cliente", "negociacao": "em negociação"}.get(str(novo), str(novo))
        self._registrar(
            "conta", conta["id"], "sistema", f"A conta passou a {rotulo}.",
            {"estagio": [str(atual), str(novo)]}, autor,
        )  # fmt: skip

    # ------------------------------------------------------------------ produto e apoio
    def planos(self, quem: Colaborador) -> list[dict[str, Any]]:
        quem.exigir(Modulo.COMERCIAL, Nivel.LER)
        return self._repo.planos()

    def organizacoes_produto(self, quem: Colaborador) -> list[dict[str, Any]]:
        quem.exigir(Modulo.CLIENTES, Nivel.LER)
        return self._repo.organizacoes_produto()

    def resumo(self, quem: Colaborador) -> dict[str, Any]:
        if not (quem.pode(Modulo.COMERCIAL, Nivel.LER) or quem.pode(Modulo.CLIENTES, Nivel.LER)):
            return {}
        return self._repo.resumo_comercial()

    # ------------------------------------------------------------------ automações
    def _quem_atende(self) -> UUID | None:
        """Quem do comercial recebe o lead: entre os que editam o Comercial (o papel comercial
        antes dos administradores), quem está com menos oportunidades abertas."""
        candidatos = []
        for linha in self._colaboradores.listar():
            if not linha["ativo"]:
                continue
            c = colaborador_de(linha)
            if c.pode(Modulo.COMERCIAL, Nivel.EDITAR):
                candidatos.append(c)
        if not candidatos:
            return None
        abertas: dict[UUID, int] = {}
        for o in self._repo.listar_oportunidades(fechadas_dias=0):
            if o["responsavel_id"] and Etapa(o["etapa"]).aberta:
                abertas[o["responsavel_id"]] = abertas.get(o["responsavel_id"], 0) + 1
        escolhido = min(
            candidatos,
            key=lambda c: ("comercial" not in c.papeis, abertas.get(c.id, 0), c.nome),
        )
        return escolhido.id

    def _encaminhar(self, conta_id: UUID, oportunidade_id: UUID, titulo: str, aviso: str) -> None:
        """Dá dono ao lead novo, cria a tarefa de responder em 24 h e avisa a pessoa."""
        para = self._quem_atende()
        if para is None:
            return
        conta = self._repo.obter_conta(conta_id)
        if conta is not None and conta["responsavel_id"] is None:
            self._repo.atualizar_conta(conta_id, {"responsavel_id": para})
        op = self._repo.obter_oportunidade(oportunidade_id)
        if op is not None and op["responsavel_id"] is None:
            self._repo.atualizar_oportunidade(oportunidade_id, {"responsavel_id": para})
        nome = (self._colaboradores.obter(para) or {}).get("nome", "")
        self._registrar("conta", conta_id, "sistema", f"Lead encaminhado para {nome}.")
        if self._tarefas is None:
            return
        tarefa_id = self._tarefas.criar(
            {
                "titulo": titulo[:200],
                "prioridade": "alta",
                "responsavel_id": para,
                "conta_id": conta_id,
                "oportunidade_id": oportunidade_id,
                "prazo": self._hoje() + timedelta(days=1),
                "etiquetas": ["lead"],
                "descricao": "Responder em até 24 h. O histórico do contato está na ficha.",
            },  # fmt: skip
            [],
        )
        self._historico.registrar(
            "tarefa", str(tarefa_id), "sistema", "Tarefa criada sozinha: lead novo.", {}, None
        )
        self._tarefas.notificar(para, "lead_novo", aviso, f"/clientes/{conta_id}", None)

    def importar_entradas(self) -> int:
        """Leads do site e pedidos de plano do app entram sozinhos no funil (worker e botão)."""
        total = 0
        for item in self._repo.importar_contatos_site():
            ct = item["contato"]
            texto = f"Lead recebido pelo site: {ct['nome']}."
            if ct.get("fonte"):
                veio = ct["fonte"] + (f" · {ct['campanha']}" if ct.get("campanha") else "")
                texto += f" Veio de: {veio}."
            if ct.get("mensagem"):
                texto += f" Mensagem: {ct['mensagem']}"
            self._registrar("conta", item["conta_id"], "sistema", texto)
            self._registrar(
                "oportunidade",
                item["oportunidade_id"],
                "sistema",
                "Criada pelo formulário do site"
                + (f" (campanha {ct['fonte']} · {ct['campanha']})." if ct.get("campanha") else "."),
            )
            self._encaminhar(
                item["conta_id"], item["oportunidade_id"], f"Responder lead do site: {ct['nome']}",
                f"Lead novo do site para você: {ct['nome']}. Responda em até 24 h.",
            )  # fmt: skip
            total += 1
        for item in self._repo.importar_pedidos_plano():
            p = item["pedido"]
            texto = f"Pedido do plano {p['plano_codigo']} ({p['ciclo']}) feito no app."
            if p.get("mensagem"):
                texto += f" Mensagem: {p['mensagem']}"
            self._registrar("conta", item["conta_id"], "sistema", texto)
            self._registrar("oportunidade", item["oportunidade_id"], "sistema", texto)
            nome_org = p.get("organizacao_nome") or "cliente do app"
            self._encaminhar(
                item["conta_id"], item["oportunidade_id"],
                f"Atender pedido do plano {p['plano_codigo']}: {nome_org}",
                f"Pedido de plano feito no app para você: {nome_org}. Responda em até 24 h.",
            )  # fmt: skip
            total += 1
        return total

    def importar(self, quem: Colaborador) -> int:
        quem.exigir(Modulo.COMERCIAL, Nivel.EDITAR)
        return self.importar_entradas()
