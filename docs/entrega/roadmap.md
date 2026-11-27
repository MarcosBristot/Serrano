# Roadmap de evolução tecnológica

Este documento apresenta o estágio atual da plataforma e as próximas funcionalidades, melhorias
técnicas e evoluções previstas. As datas são metas da equipe, alinhadas ao plano de negócio, e
podem ser ajustadas conforme o uso pelos clientes.

**Objetivo da evolução:** reunir todas as máquinas da fazenda, de todas as marcas, num único painel,
sem trabalho manual de coleta. No MVP, o produtor envia pelo painel o arquivo gravado pelo monitor.
A principal evolução é receber os dados diretamente das plataformas online das fabricantes.

```mermaid
timeline
    title Serrano: evolução
    2026 T3 : Estudo e dados de exemplo
            : Backend v1 (M1 a M9)
    2026 T4 : Painel, site e LGPD
            : Envio de arquivo grande em partes
            : Leitores de várias marcas (ISOBUS, Trimble, John Deere)
            : Validação em 2 fazendas piloto
    2027 T1 : Planos comerciais no sistema
            : Pilotos pagos
            : Servidor dedicado ou nuvem
            : E-mail transacional
    2027 T2 : Nuvem das fabricantes (1º conector)
            : App de campo (PWA)
            : Upload retomável
    2027 T3 : Leitores Case IH e New Holland
            : Primeira cooperativa
    2027 T4+ : Modelos de previsão de consumo
             : Telemetria Stara e Jacto
             : Zero trabalho manual nas principais marcas
```

## Estágio atual (MVP em produção)

| Área | Situação |
|---|---|
| Coleta de dados | Envio do arquivo do monitor pelo painel ou pela API, até 10 GB, em partes com novas tentativas automáticas. O formato é reconhecido automaticamente. |
| Marcas e formatos | ISOBUS (padrão de diversas fabricantes), Trimble (Massey Ferguson), John Deere Gen4 e GreenStar 3, convertidos para um schema universal. |
| Indicadores | Horas de motor e de trabalho, tempo parado, área, diesel por hectare (L/ha) e custo por hectare (R$/ha) por máquina, talhão e safra; mapa de calor do consumo. |
| Alertas | Ociosidade e consumo acima da linha de base de cada máquina, com notificação por e-mail e webhook. |
| Gestão | Equipe com papéis, chaves de API, auditoria, exportação CSV/XLSX e direitos do titular (LGPD). |
| Qualidade | 314 testes automatizados, 91% de cobertura do backend e CI em todo pull request. |
| Validação | Dados reais de 2 fazendas piloto da região de Passo Fundo, com máquinas de marcas diferentes no mesmo painel. |

## Evolução da coleta de dados

| Etapa | Prazo | Entrega técnica | Ação do produtor |
|---|---|---|---|
| MVP | Em produção | Envio do arquivo pelo painel ou pela API, com processamento automático | Envia o arquivo do monitor |
| Primeiro conector | 2º trimestre de 2027 | Integração com a plataforma online de uma fabricante: autorização do produtor (OAuth), sincronização agendada e entrada na mesma fila de processamento | Autoriza a conexão uma única vez |
| Expansão | 2º semestre de 2027 | Conectores para as demais marcas presentes nas frotas dos clientes, priorizados pela base instalada na região | Nenhuma, nas marcas conectadas |
| Zero trabalho manual | Contínuo | Frota inteira recebida automaticamente; o envio de arquivo permanece para máquinas sem conectividade | Consulta o painel |

Cada conector é uma nova porta de entrada de dados. Leitores, indicadores, alertas e painel
permanecem os mesmos (ver [arquitetura](arquitetura.md)).

## Curto prazo (1º trimestre de 2027)

| Entrega | Detalhe técnico |
|---|---|
| Planos comerciais no sistema | Cadastro dos quatro planos (Essencial, Profissional, Completo e Grupo), limite de usuários por plano (o de máquinas já existe) e liberação de recursos conforme o plano. Os recursos de todos os planos já estão implementados. |
| Infraestrutura | Migração da produção para servidor dedicado ou nuvem em São Paulo (Supabase Pro e contêiner gerenciado), com armazenamento em nuvem e política de retenção. |
| E-mail transacional | Provedor dedicado para redefinição de senha, alertas e resumo semanal. |
| Pilotos pagos | Acompanhamento de uso e de envios das fazendas piloto após o período de teste. |
| Onboarding | Conta de demonstração, guia de envio do arquivo do monitor e estimativa do tempo de processamento. |
| Segurança | Autenticação em dois fatores para administradores das contas e teste de intrusão. |

## Médio prazo (2º e 3º trimestres de 2027)

| Entrega | Detalhe técnico |
|---|---|
| Nuvem das fabricantes (2º tri) | Primeiro conector: autorização do produtor por OAuth, tokens armazenados cifrados, sincronização agendada e idempotente (SHA-256) e entrada na fila de processamento existente. A primeira fabricante será a de maior presença nas fazendas clientes entre as que oferecem API aberta. |
| App de campo (2º tri) | Painel como PWA instalável, com alertas push e funcionamento com conexão instável. |
| Upload retomável (2º tri) | Retomada de envios interrompidos em conexões rurais. |
| Novas marcas (3º tri) | Leitores Case IH e New Holland (AFS, Intelliview) e Climate FieldView, seguindo o contrato de leitores existente. |
| Cooperativas (3º tri) | Várias unidades na mesma conta e consolidação por grupo. |

## Longo prazo (4º trimestre de 2027 em diante)

| Entrega | Detalhe técnico |
|---|---|
| Inteligência preditiva | Modelos de aprendizado de máquina treinados com a base agregada: previsão de consumo por operação e talhão, detecção de anomalias multivariada e recomendação de manutenção pelo padrão de uso. |
| Assistente de consulta | Perguntas em linguagem natural sobre a frota, por exemplo: qual talhão teve o maior custo na safra. |
| Novas integrações | Telemetria Stara e Jacto. |
| Zero trabalho manual | Conectores para as principais marcas das frotas dos clientes. |
| Grupos e cooperativas | Operação em escala com várias unidades e integração com ERP. |
