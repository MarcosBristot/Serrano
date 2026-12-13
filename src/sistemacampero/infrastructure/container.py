"""Raiz de composição: o único módulo que conhece as classes concretas."""

from __future__ import annotations

from dataclasses import asdict, dataclass

from sistemacampero.application.alertas import ServicoAlertas, ServicoNotificacoes
from sistemacampero.application.cadastro import ServicoCadastro
from sistemacampero.application.equipe import ServicoEquipe
from sistemacampero.application.exportacao import ServicoExportacao
from sistemacampero.application.fechamento import ServicoFechamento
from sistemacampero.application.gestao.assinaturas import ServicoAssinaturas
from sistemacampero.application.gestao.campanhas import ServicoCampanhas
from sistemacampero.application.gestao.colaboradores import ServicoColaboradores
from sistemacampero.application.gestao.crm import ServicoCrm
from sistemacampero.application.gestao.documentos import ServicoDocumentos
from sistemacampero.application.gestao.financeiro import ServicoFinanceiro
from sistemacampero.application.gestao.processos import ServicoProcessos
from sistemacampero.application.gestao.reunioes import ServicoReunioes
from sistemacampero.application.gestao.tarefas import ServicoTarefas
from sistemacampero.application.ingestao import ExecutorDeJobs, ServicoIngestao
from sistemacampero.application.kpis import ServicoKpis
from sistemacampero.application.manutencao import ServicoManutencao
from sistemacampero.application.processamento import ProcessadorDeArquivo
from sistemacampero.application.resumo_semanal import ServicoResumoSemanal
from sistemacampero.application.tenancy import ServicoTenancy
from sistemacampero.application.titular import ServicoTitular
from sistemacampero.domain.ingestao import TipoJob
from sistemacampero.domain.ports import Armazenamento, VerificadorDeProntidao, VerificadorDeToken
from sistemacampero.domain.services.rules import ConfigRegras
from sistemacampero.infrastructure.config import Settings
from sistemacampero.infrastructure.notificacoes import Cifra, Notificador
from sistemacampero.infrastructure.parsers.john_deere_gen4.masterdata import ler_cadastro_gen4
from sistemacampero.infrastructure.parsers.registry import registro_padrao
from sistemacampero.infrastructure.parsers.shapefile import ler_linhas, ler_perimetro
from sistemacampero.infrastructure.persistence.alertas import PostgresRepositorioAlertas
from sistemacampero.infrastructure.persistence.cadastro import PostgresRepositorioCadastro
from sistemacampero.infrastructure.persistence.campanhas import PostgresCampanhas
from sistemacampero.infrastructure.persistence.contatos import PostgresAceites, PostgresContatos
from sistemacampero.infrastructure.persistence.db import Database
from sistemacampero.infrastructure.persistence.equipe import PostgresRepositorioEquipe
from sistemacampero.infrastructure.persistence.exportacao import PostgresExportacoes
from sistemacampero.infrastructure.persistence.fechamento import PostgresFechamento
from sistemacampero.infrastructure.persistence.gestao.assinaturas import PostgresAssinaturas
from sistemacampero.infrastructure.persistence.gestao.colaboradores import (
    PostgresColaboradores,
    PostgresHistorico,
)
from sistemacampero.infrastructure.persistence.gestao.crm import PostgresCrm
from sistemacampero.infrastructure.persistence.gestao.documentos import PostgresDocumentos
from sistemacampero.infrastructure.persistence.gestao.financeiro import PostgresFinanceiro
from sistemacampero.infrastructure.persistence.gestao.processos import PostgresProcessos
from sistemacampero.infrastructure.persistence.gestao.reunioes import PostgresReunioes
from sistemacampero.infrastructure.persistence.gestao.tarefas import PostgresTarefas
from sistemacampero.infrastructure.persistence.ingestao import (
    PostgresFilaDeJobs,
    PostgresRepositorioIngestao,
)
from sistemacampero.infrastructure.persistence.kpis import PostgresConsultasKpi, somas
from sistemacampero.infrastructure.persistence.manutencao import PostgresManutencao
from sistemacampero.infrastructure.persistence.organizacoes import (
    PostgresRepositorioOrganizacoes,
)
from sistemacampero.infrastructure.persistence.plataforma import PostgresPlataforma
from sistemacampero.infrastructure.persistence.resultados import PostgresRepositorioResultados
from sistemacampero.infrastructure.persistence.resumo_semanal import PostgresResumoSemanal
from sistemacampero.infrastructure.persistence.titular import PostgresTitular, RegistrosDeAcesso
from sistemacampero.infrastructure.persistence.usuarios import EspelhoDeUsuarios
from sistemacampero.infrastructure.security.jwt import (
    CacheJwks,
    VerificadorJwtSupabase,
    buscar_jwks_http,
)
from sistemacampero.infrastructure.storage.local import ArmazenamentoLocal
from sistemacampero.infrastructure.storage.supabase import ArmazenamentoSupabase


class Prontidao:
    def __init__(self, db: Database, storage: Armazenamento) -> None:
        self._db = db
        self._storage = storage

    def verificar(self) -> dict[str, str]:
        checks: dict[str, str] = {}
        for nome, teste in (("banco", self._db.ping), ("storage", self._storage.verificar)):
            try:
                teste()
                checks[nome] = "ok"
            except Exception as exc:  # o /ready só reporta
                checks[nome] = f"erro: {type(exc).__name__}"
        return checks


@dataclass
class Container:
    settings: Settings
    tenancy: ServicoTenancy
    verificador_token: VerificadorDeToken
    prontidao: VerificadorDeProntidao
    ingestao: ServicoIngestao | None = None
    repo_ingestao: PostgresRepositorioIngestao | None = None
    fila: PostgresFilaDeJobs | None = None
    executor: ExecutorDeJobs | None = None
    cadastro: PostgresRepositorioCadastro | None = None
    servico_cadastro: ServicoCadastro | None = None
    consultas_kpi: PostgresConsultasKpi | None = None
    kpis: ServicoKpis | None = None
    repo_alertas: PostgresRepositorioAlertas | None = None
    alertas: ServicoAlertas | None = None
    notificacoes: ServicoNotificacoes | None = None
    notificador: Notificador | None = None
    cifra: Cifra | None = None
    repo_equipe: PostgresRepositorioEquipe | None = None
    equipe: ServicoEquipe | None = None
    repo_exportacao: PostgresExportacoes | None = None
    contatos: PostgresContatos | None = None
    aceites: PostgresAceites | None = None
    titular: ServicoTitular | None = None
    acessos: RegistrosDeAcesso | None = None
    exportacao: ServicoExportacao | None = None
    db: Database | None = None
    fechamento: ServicoFechamento | None = None
    manutencao: ServicoManutencao | None = None
    resumo_semanal: ServicoResumoSemanal | None = None
    espelho_usuarios: EspelhoDeUsuarios | None = None
    # Serrano OS (gestão interna)
    repo_colaboradores: PostgresColaboradores | None = None
    colaboradores: ServicoColaboradores | None = None
    crm: ServicoCrm | None = None
    tarefas: ServicoTarefas | None = None
    processos: ServicoProcessos | None = None
    reunioes: ServicoReunioes | None = None
    financeiro: ServicoFinanceiro | None = None
    documentos: ServicoDocumentos | None = None
    assinaturas: ServicoAssinaturas | None = None
    campanhas: ServicoCampanhas | None = None
    plataforma: PostgresPlataforma | None = None

    def fechar(self) -> None:
        if self.db is not None:
            self.db.fechar()


def construir_storage(settings: Settings) -> Armazenamento:
    if settings.storage_backend == "supabase":
        assert settings.supabase_url is not None and settings.supabase_secret_key is not None
        return ArmazenamentoSupabase(
            str(settings.supabase_url), settings.supabase_secret_key.get_secret_value()
        )
    return ArmazenamentoLocal(settings.storage_dir)


def construir(settings: Settings, storage: Armazenamento | None = None) -> Container:
    db = Database(
        settings.database_url.get_secret_value(),
        min_size=settings.db_pool_min,
        max_size=settings.db_pool_max,
        modo_pooler=settings.db_modo_pooler,
    )
    storage = storage or construir_storage(settings)
    jwks = (
        CacheJwks(buscar_jwks_http(settings.jwks_url), ttl_s=settings.jwks_cache_s)
        if settings.jwks_url
        else None
    )
    segredo = settings.supabase_jwt_secret
    verificador = VerificadorJwtSupabase(
        audience=settings.jwt_audience,
        issuer=settings.jwt_issuer,
        jwks=jwks,
        segredo_hs256=segredo.get_secret_value() if segredo else None,
    )
    repo_ingestao = PostgresRepositorioIngestao(db)
    cadastro = PostgresRepositorioCadastro(db)
    consultas = PostgresConsultasKpi(db)
    repo_alertas = PostgresRepositorioAlertas(db)
    repo_equipe = PostgresRepositorioEquipe(db)
    repo_exportacao = PostgresExportacoes(db)
    servico_alertas = ServicoAlertas(repo_alertas, repo_ingestao)
    cifra = Cifra(settings.chave_cifragem.get_secret_value() if settings.chave_cifragem else None)
    smtp = (
        {
            "host": settings.smtp_host,
            "porta": settings.smtp_porta,
            "usuario": settings.smtp_usuario,
            "senha": settings.smtp_senha.get_secret_value() if settings.smtp_senha else None,
            "remetente": settings.smtp_remetente or "alertas@serrano.local",
            "tls": settings.smtp_tls,
        }
        if settings.smtp_host
        else None
    )
    notificador = Notificador(
        cifra, smtp, str(settings.frontend_url) if settings.frontend_url else None
    )
    regras = ConfigRegras()
    executor = ExecutorDeJobs(
        repo=repo_ingestao,
        storage=storage,
        processador=ProcessadorDeArquivo(registro_padrao(), regras),
        resultados=PostgresRepositorioResultados(db),
        versao_regras=regras.versao,
        config_regras=asdict(regras),
        cadastro=cadastro,
        leitor_cadastro=ler_cadastro_gen4,
        alertas=servico_alertas,
        leitor_contorno=ler_perimetro,
        leitor_linhas=ler_linhas,
    )
    exportacao = ServicoExportacao(repo_exportacao, repo_ingestao, storage, regras.versao)
    executor.registrar(TipoJob.EXPORTAR, exportacao.executar)
    kpis = ServicoKpis(consultas, somas, regras.versao)
    manutencao = ServicoManutencao(PostgresManutencao(db))
    repo_colaboradores = PostgresColaboradores(db)
    historico_os = PostgresHistorico(db)
    repo_tarefas_os = PostgresTarefas(db)
    tarefas_os = ServicoTarefas(repo_tarefas_os, repo_colaboradores, historico_os)
    return Container(
        settings=settings,
        tenancy=ServicoTenancy(PostgresRepositorioOrganizacoes(db)),
        verificador_token=verificador,
        prontidao=Prontidao(db, storage),
        ingestao=ServicoIngestao(repo_ingestao, storage, settings.max_upload_mb * 1024**2),
        repo_ingestao=repo_ingestao,
        fila=PostgresFilaDeJobs(db),
        executor=executor,
        cadastro=cadastro,
        servico_cadastro=ServicoCadastro(cadastro, repo_ingestao),
        consultas_kpi=consultas,
        kpis=kpis,
        repo_alertas=repo_alertas,
        alertas=servico_alertas,
        notificacoes=ServicoNotificacoes(repo_alertas, notificador),
        notificador=notificador,
        cifra=cifra,
        repo_equipe=repo_equipe,
        repo_exportacao=repo_exportacao,
        exportacao=exportacao,
        contatos=PostgresContatos(db),
        campanhas=ServicoCampanhas(PostgresCampanhas(db)),
        plataforma=PostgresPlataforma(db),
        aceites=PostgresAceites(db),
        titular=ServicoTitular(PostgresTitular(db), storage, settings.carencia_exclusao_dias),
        acessos=RegistrosDeAcesso(db),
        equipe=ServicoEquipe(repo_equipe, notificador.convite if smtp else None),
        db=db,
        fechamento=ServicoFechamento(PostgresFechamento(db), regras.versao),
        manutencao=manutencao,
        resumo_semanal=ServicoResumoSemanal(
            PostgresResumoSemanal(db),
            kpis,
            manutencao,
            notificador,
            str(settings.frontend_url) if settings.frontend_url else None,
        ),
        espelho_usuarios=EspelhoDeUsuarios(db) if settings.hospedagem == "casa" else None,
        repo_colaboradores=repo_colaboradores,
        colaboradores=ServicoColaboradores(repo_colaboradores, historico_os),
        crm=ServicoCrm(PostgresCrm(db), repo_colaboradores, historico_os, repo_tarefas_os),
        tarefas=tarefas_os,
        processos=ServicoProcessos(PostgresProcessos(db), repo_colaboradores, tarefas_os),
        reunioes=ServicoReunioes(
            PostgresReunioes(db), repo_colaboradores, historico_os, tarefas_os, repo_tarefas_os
        ),
        financeiro=ServicoFinanceiro(
            PostgresFinanceiro(db), repo_colaboradores, historico_os, repo_tarefas_os
        ),
        assinaturas=ServicoAssinaturas(
            PostgresAssinaturas(db), repo_colaboradores, historico_os, repo_tarefas_os
        ),
        documentos=ServicoDocumentos(
            PostgresDocumentos(db),
            repo_colaboradores,
            historico_os,
            repo_tarefas_os,
            storage,
            tarefas=tarefas_os,
        ),
    )
