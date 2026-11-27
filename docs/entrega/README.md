# Serrano: documentação técnica

**Serrano** é uma plataforma SaaS de gestão de frotas agrícolas. Ela lê os dados que os monitores das
máquinas já gravam, de marcas diferentes, e mostra ao produtor quanto cada máquina trabalhou, quanto
tempo ficou parada e quanto custou cada hectare. A empresa fica em Passo Fundo (RS) e atende
produtores de Passo Fundo e região.

**Estágio atual:** o MVP está em produção e foi validado com 2 fazendas piloto. No MVP, o produtor
envia pelo painel o arquivo gravado pelo monitor da máquina. Leitura, limpeza, cálculo dos
indicadores e alertas são automáticos. O objetivo da evolução técnica é eliminar o trabalho manual,
recebendo os dados diretamente das plataformas online das fabricantes ([roadmap](roadmap.md)).

> **Versões em PDF e Word:** [Dossiê técnico completo (PDF)](arquivos/Serrano%20-%20Dossi%C3%AA%20t%C3%A9cnico%20completo.pdf)
> e todos os documentos separados em [`arquivos/`](arquivos). Diagramas em PNG em [`diagramas/`](diagramas).

## Índice da submissão

| Item | Documento | Conteúdo |
|---|---|---|
| Repositório de código-fonte | https://github.com/MarcosBristot/Serrano | Código do backend, painel, site, migrations, testes e CI (repositório público) |
| Diagrama de arquitetura | [arquitetura.md](arquitetura.md) | Componentes, camadas do backend, fluxo de processamento e entrada de dados |
| Diagrama do banco de dados (DER) | [banco-de-dados.md](banco-de-dados.md) | 39 tabelas, 76 chaves estrangeiras, atributos e relacionamentos |
| Documentação das APIs | [api.md](api.md) | Swagger: https://api.sistemaserrano.com.br/docs · especificação [openapi.json](openapi.json) |
| Inteligência artificial e algoritmos | [inteligencia.md](inteligencia.md) | Algoritmos de decisão automática, integrações e evolução para modelos preditivos |
| Plano de testes | [plano-de-testes.md](plano-de-testes.md) | 314 testes automatizados, 91% de cobertura, 22 cenários com critérios de validação |
| Segurança da informação | [seguranca.md](seguranca.md) | Autenticação, autorização por papéis, isolamento por cliente, auditoria e LGPD |
| Infraestrutura e implantação | [infraestrutura.md](infraestrutura.md) | Ambientes, serviços em nuvem, configuração e CI/CD |
| MVP em funcionamento | https://app.sistemaserrano.com.br | Painel do cliente; site institucional em https://sistemaserrano.com.br |
| Backlog e gestão das atividades | [backlog.md](backlog.md) | Entregas concluídas, pendentes e próximas, com os pull requests |
| Roadmap de evolução tecnológica | [roadmap.md](roadmap.md) | Funcionalidades, melhorias técnicas e evolução por trimestre |

## Tecnologias

| Área | Tecnologias |
|---|---|
| Backend | Python 3.11, FastAPI, Pydantic v2, psycopg 3, numpy, pandas, PyArrow, Shapely, pyproj |
| Banco de dados | PostgreSQL 16, PostGIS, Row Level Security, telemetria particionada por mês |
| Frontend | React 18, TypeScript, Vite, TanStack Query, MapLibre GL, Recharts |
| Autenticação | Supabase Auth (JWT validado por JWKS) |
| Infraestrutura | Docker Compose, Cloudflare (DNS, Tunnel, Workers), GitHub Actions |
| Qualidade | pytest, pytest-cov, ruff, mypy, auditoria de dependências |

## Indicadores do projeto

| Indicador | Valor |
|---|---|
| Testes automatizados | 314, com 91% de cobertura do backend e CI em todo pull request |
| API | 108 operações em 88 rotas, documentadas em OpenAPI 3 |
| Banco de dados | 39 tabelas, todas as tabelas de cliente com Row Level Security |
| Formatos de monitor suportados | ISOBUS (ISO 11783), Trimble (Massey Ferguson), John Deere Gen4 e GreenStar 3 |
| Validação em campo | 2 fazendas piloto, 12,5 mil arquivos reais lidos e 4.406 operações processadas |

## Acesso para avaliação

- O repositório é público e não exige convite.
- O MVP permite criar uma conta pelo próprio painel, com teste gratuito de 30 dias.
- A especificação da API também está publicada no repositório ([openapi.json](openapi.json)), com
  visualização em Swagger:
  https://petstore.swagger.io/?url=https://raw.githubusercontent.com/MarcosBristot/Serrano/main/docs/entrega/openapi.json
