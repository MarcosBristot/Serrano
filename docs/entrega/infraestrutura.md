# Infraestrutura e implantação (deploy)

## Ambientes

| Ambiente | Onde | Para quê |
|---|---|---|
| Desenvolvimento | `docker compose up` na máquina do desenvolvedor ([`docker-compose.yml`](../../docker-compose.yml)) | PostGIS, migrations, API e worker locais; Swagger em `http://localhost:8000/docs`. |
| Teste (CI) | GitHub Actions com PostGIS em contêiner | Banco novo a cada execução, todas as migrations aplicadas. |
| Produção (piloto) | Servidor próprio com Docker Compose ([`docker-compose.casa.yml`](../../docker-compose.casa.yml)) + Cloudflare + Supabase Auth | Clientes piloto e demonstração. |
| Produção (nuvem, planejada) | Supabase Pro (São Paulo) + API e worker em contêiner gerenciado (Fly.io/Railway) | Escala com clientes pagantes ([`docs/deploy.md`](../deploy.md)). |

## Produção atual (piloto)

```mermaid
flowchart TB
    subgraph Internet
        U["Usuários"]
        DNS["Cloudflare DNS<br/>sistemaserrano.com.br"]
    end
    subgraph Cloudflare
        W1["Worker www<br/>site"]
        W2["Worker app<br/>painel"]
        T["Tunnel<br/>api.sistemaserrano.com.br"]
    end
    subgraph Supabase
        A["Auth<br/>(login e JWT)"]
    end
    subgraph Servidor["Servidor de produção (Docker Compose)"]
        TU["tunel<br/>cloudflared (HTTP/2)"]
        API["api<br/>FastAPI (uvicorn)"]
        WK["worker x2"]
        DB[("db<br/>PostGIS 16")]
        MG["migrate<br/>(roda e sai)"]
        BK["backup<br/>pg_dump diário"]
        VOL[("volume storage")]
    end
    NUVEM[("Pasta sincronizada<br/>na nuvem (backups)")]

    U --> DNS --> W1 & W2
    W2 --> A
    W2 --> T --> TU --> API
    API --> DB & VOL
    WK --> DB & VOL
    MG --> DB
    BK --> DB & VOL
    BK --> NUVEM
```

| Serviço | Imagem / tecnologia | Função |
|---|---|---|
| `db` | `postgis/postgis:16-3.4` | Banco com RLS; porta só em `127.0.0.1`. |
| `migrate` | Imagem da aplicação | Aplica as migrations versionadas e encerra; API e worker só sobem depois dele. |
| `api` | Imagem da aplicação (Python 3.11, uvicorn) | API REST; health check em `/health` e `/ready`. |
| `worker` (2 réplicas) | Imagem da aplicação | Processa a fila de jobs. |
| `tunel` | `cloudflare/cloudflared` | Publica a API em `api.sistemaserrano.com.br` sem abrir portas (protocolo HTTP/2). |
| `backup` | Script [`deploy/casa/backup.sh`](../../deploy/casa/backup.sh) | `pg_dump` diário + espelho dos arquivos; retenção de 7 dias; cópia numa pasta sincronizada na nuvem. |
| Site e painel | Cloudflare Workers (`www` e `app`) | Build automático a cada push na `main` (Workers Builds). |
| Autenticação | Supabase Auth (nuvem) | Cadastro, login e chaves JWKS. |

O procedimento de operação e resposta a incidentes está no [runbook](../runbook.md).

## Configuração (variáveis de ambiente)

Validadas no boot com Pydantic (`infrastructure/config.py`); a aplicação não sobe com configuração
inválida. Modelo em [`.env.example`](../../.env.example). Segredos ficam fora do Git.

| Grupo | Variáveis |
|---|---|
| Ambiente | `AMBIENTE` (dev, test, staging, prod), `HOSPEDAGEM` (nuvem ou servidor próprio) |
| Banco | `DATABASE_URL`, `CAMPERO_BACKEND_SENHA` |
| Autenticação | `SUPABASE_URL` (JWKS), `SUPABASE_SECRET_KEY` |
| Armazenamento | `STORAGE_BACKEND` (local, supabase), `STORAGE_DIR` |
| Limites | `MAX_UPLOAD_MB` (hoje 10 GB), limites de requisição por minuto |
| E-mail | `SMTP_HOST`, `SMTP_PORTA`, `SMTP_USUARIO`, `SMTP_SENHA`, `SMTP_REMETENTE` |
| Túnel e backup | `TUNNEL_TOKEN`, `BACKUP_DIR`, `BACKUP_DIAS` |
| CORS | origens permitidas do painel e do site |

## Integração e entrega contínuas (CI/CD)

| Workflow | Quando | O que faz |
|---|---|---|
| [`ci.yml`](../../.github/workflows/ci.yml) | Todo pull request e push na `main` | **qualidade** (ruff format, ruff check, mypy), **testes** (pytest com PostGIS real), **segurança** (auditoria de dependências), **imagem** (build do Docker). |
| [`migrations.yml`](../../.github/workflows/migrations.yml) | Push na `main` com migration nova, quando o banco é o Supabase | Aplica as migrations no banco de nuvem. |
| [`deploy.yml`](../../.github/workflows/deploy.yml) | Depois do CI verde na `main`, ou manual | Deploy da API e do worker no Fly.io (ambiente de nuvem). |
| Workers Builds (Cloudflare) | Push na `main` | Build e publicação do site (`www`) e do painel (`app`). |

Fluxo de uma mudança:

1. Branch e pull request; o CI precisa passar.
2. Merge na `main`: site e painel são publicados automaticamente na Cloudflare.
3. Backend no servidor: atualização das imagens com Docker Compose. O serviço `migrate` aplica as
   migrations novas antes de API e worker subirem.
4. Conferência: `GET /health`, rota nova no `/openapi.json` e o painel publicado.

## Observabilidade e operação

- **Saúde:** `/health` (processo) e `/ready` (banco e storage).
- **Logs** estruturados em JSON com `request_id`, que também volta nas respostas de erro.
- **Métricas** Prometheus em `/metrics`.
- **Fila:** rotas de admin para ver jobs e reenfileirar mortos; reaper devolve jobs de worker que morreu.
- **Runbook** com procedimentos de incidente: [`docs/runbook.md`](../runbook.md).

## Evolução da infraestrutura

| Item | Situação atual | Próximo passo |
|---|---|---|
| Hospedagem da API | Servidor próprio do piloto, exposto pelo Cloudflare Tunnel | Servidor dedicado e, com clientes pagantes, nuvem em São Paulo (Supabase Pro e contêiner gerenciado em Fly.io ou Railway), já preparada no `deploy.yml`. |
| Armazenamento | Volume local com backup diário | Armazenamento em nuvem com política de retenção do arquivo bruto. |
| E-mail transacional | SMTP configurável | Provedor transacional para redefinição de senha e alertas. |

Custos estimados da nuvem em [`docs/deploy.md`](../deploy.md).
