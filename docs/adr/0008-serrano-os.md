# ADR 0008 — Serrano OS: gestão interna sobre a plataforma existente

Status: **aceita** · Fase 0 implementada · Data: 08/12/2026

## 1. Contexto

A Serrano precisa de um lugar único para operar a empresa: comercial, clientes, implantação, tarefas, assinaturas, documentos e financeiro. Hoje isso fica espalhado em planilhas, WhatsApp e e-mail.

A plataforma atual é o produto vendido ao produtor, e não um sistema de gestão. Mesmo assim, ela já tem quase toda a fundação que um sistema interno precisa, e parte dos dados que ele vai usar já está no banco.

## 2. O que existe hoje (análise)

### Arquitetura

| Camada | Tecnologia | Situação |
|---|---|---|
| Backend | Python 3.11, FastAPI, psycopg 3 (SQL explícito, sem ORM), camadas DDD (`domain` → `application` → `infrastructure` → `interfaces`) | Maduro, cerca de 15 mil linhas, tipado (mypy strict no domínio) |
| Worker | Processo próprio com fila durável (lease, reaper, backoff, dead-letter) e **tarefas periódicas** (`_a_cada`) | Pronto para automações agendadas |
| Banco | Supabase Postgres + PostGIS, 30 migrations versionadas, RLS em tudo, papel `campero_backend` com `app_org_atual()` por requisição | Sólido |
| Autenticação | Supabase Auth (JWT), login offline para demonstração | Pronto |
| Frontend | React 18, Vite, TypeScript, Tailwind, React Query, React Router, Recharts, lucide | Organizado; componentes de UI próprios (`ui.tsx`, `Layout.tsx`) |
| Infra | Frontend em Cloudflare (assets), API e worker em Docker na máquina de casa via Cloudflare Tunnel (`api.sistemaserrano.com.br`), CI com ruff, mypy, pytest, gitleaks e pip-audit | Funcionando |
| Testes | Unitários, contrato, regressão e integração com PostGIS real | Cerca de 314 testes |

### O que já serve ao Serrano OS

| Peça existente | Onde | Uso no Serrano OS |
|---|---|---|
| Organizações, membros, convites e papéis (`owner`/`gestor`/`leitor`) | `multiempresa.sql`, `domain/tenancy.py`, `deps.exigir()` | Login, equipe e convite de colaboradores; padrão de verificação de permissão |
| **Auditoria automática** (`interno.auditoria`: ator, ação, recurso, dados, IP, request id) | `equipe.py` | Histórico de alterações, sem criar nada novo |
| **Planos** (`produtor`, `fazenda`, `grupo`, com preço mensal e anual) | `planos_comerciais.sql` | Catálogo do CRM e das propostas |
| **Assinaturas** (`trial`/`ativa`/`suspensa`/`cancelada`, limite de máquinas) | `multiempresa.sql` | Base do módulo Assinaturas; já controla o acesso do cliente ao produto |
| **Pedidos de assinatura** feitos pelo cliente dentro do painel | `pedidos_assinatura` | Viram oportunidade (upgrade) automaticamente |
| **Leads do site** ("Solicitar demonstração", com fazenda, hectares e máquinas) | `interno.contatos` | Entrada do funil do CRM |
| Uso do produto por cliente: máquinas, envios, armazenamento, último envio, alertas | `plataforma.py`, `ingestao`, `alertas` | **Saúde do cliente**: nenhum CRM de prateleira tem isso |
| Storage (local e Supabase) com porta `Storage` | `infrastructure` | Módulo Documentos |
| Notificações por e-mail e webhook com outbox e retentativa | `notificacoes.py` | Avisos internos (vencimentos, tarefas, resumo diário) |
| Exportação CSV/XLSX | `exportacao.py` | Exportar funil, clientes e financeiro |
| Erros problem+json, request id, rate limit, métricas Prometheus | `interfaces/api` | Herdados sem esforço |
| Layout, tema, componentes e formatadores do painel | `frontend/src` | Base visual do OS, com a mesma identidade |

### O que falta

Cadastro comercial (lead, conta, pessoa de contato), funil e propostas, projetos e tarefas, cobranças mensais, financeiro gerencial, documentos por cliente, uma linha do tempo de relacionamento e o conceito de colaborador interno com permissões por módulo.

### Pontos de atenção encontrados

1. **O repositório é público** (`MarcosBristot/Serrano`). O código do OS pode ficar lá, mas dados de clientes, propostas, valores negociados, seeds e modelos com nomes reais nunca. Se a equipe preferir, dá para mover o projeto para um repositório privado antes da fase 1.
2. **Tudo sai pela mesma API pública** (`api.sistemaserrano.com.br`). As rotas do OS precisam ficar fechadas para quem não é colaborador, verificado no servidor e não só escondido no menu.
3. **A API roda numa máquina de casa.** Para 1 a 5 pessoas é suficiente, mas o OS passa a ser ferramenta de trabalho diário. O backup (`deploy/casa/backup.sh`) precisa cobrir o schema novo e ser testado.
4. O branch local atual é `docs/entrega-versao-investidores`. O trabalho do OS deve partir de `main` atualizado, em branches `feat/os-*`.

## 3. Decisão

**Evoluir, sem reconstruir.** O Serrano OS será um **novo módulo (contexto) dentro do mesmo backend, banco e frontend**, separado do produto por schema, por rotas e por permissão:

```
Banco      schema novo  gestao.*     (só o backend acessa; sem acesso via authenticated/PostgREST)
Backend    domain/gestao · application/gestao · infrastructure/persistence/gestao
           · interfaces/api/routers/gestao.py (as mesmas camadas, com as mesmas regras de dependência)
           rotas em /api/v1/os/*        protegidas por exigir_os(modulo, nivel)
Worker     novas tarefas periódicas     (mesmo processo, mesma fila)
Frontend   frontend/os.html + src/os/   segunda entrada do Vite, reaproveitando lib/ e componentes/
Deploy     os.sistemaserrano.com.br     (mesmo build, outro worker da Cloudflare)
```

Motivos:
- O produto e a gestão compartilham clientes, planos e assinaturas. Com o mesmo banco, a integração é uma chave estrangeira, não uma sincronização entre sistemas.
- Login, auditoria, fila, storage, e-mail, testes, CI e deploy já existem e são reaproveitados como estão.
- Com schema e rotas próprios, o OS pode virar serviço separado no futuro sem reescrita.

Alternativas descartadas:
- **CRM ou ERP de prateleira** (Pipedrive, Bling, Notion e outros): não enxergam o uso do produto, exigiriam integrações e pagariam por usuário uma parte pequena do que a Serrano precisa.
- **Aplicação nova do zero:** refaria login, auditoria, fila e deploy, e duplicaria clientes e assinaturas.
- **Telas do OS dentro do painel do cliente:** misturaria público externo e interno no mesmo menu e no mesmo controle de acesso.

## 4. Modelo de dados proposto (schema `gestao`)

Princípio: **poucas tabelas, ligadas entre si e ao produto**. Lead e cliente são a mesma entidade em estágios diferentes, para que o histórico nunca se perca na conversão.

```
gestao.colaboradores   usuario_id → auth.users · nome · papel (admin|comercial|operacao|financeiro)
                       · permissoes jsonb (módulo → nenhum|ler|editar) · ativo

gestao.contas          a empresa ou o produtor (lead → cliente)
                       nome · documento (CPF/CNPJ) · cidade/UF · hectares · maquinas · marcas[]
                       · estagio (lead|negociacao|cliente|inativo) · origem (site|indicacao|evento|ativo|app)
                       · responsavel_id · organizacao_id → public.organizacoes (o vínculo com o produto)
                       · contato_site_id → interno.contatos · tags[]
gestao.pessoas         contatos da conta: nome · cargo · telefone · e-mail · principal

gestao.oportunidades   conta_id · titulo · etapa (novo|qualificado|demonstracao|proposta|negociacao|ganha|perdida)
                       · plano_codigo → public.planos · ciclo · maquinas · valor_mensal_centavos
                       · probabilidade · previsao_fechamento · motivo_perda · responsavel_id
gestao.propostas       oportunidade_id · versao · plano · ciclo · valor · desconto · validade
                       · status (rascunho|enviada|aceita|recusada) · documento_id

  (assinatura = public.assinaturas, que ganha: conta_id · ciclo · valor_centavos acordado · dia_vencimento)
gestao.cobrancas       assinatura_id · competencia (mês) · valor · vencimento · pago_em · forma
                       · status (aberta|paga|atrasada|cancelada)

gestao.modelos_projeto nome · etapas jsonb (etapa → tarefas, responsável padrão e prazo relativo em dias)
gestao.projetos        conta_id · tipo (implantacao|suporte|interno) · nome · status · inicio · prazo · responsavel_id
gestao.etapas          projeto_id · ordem · nome · prazo · status
gestao.tarefas         titulo · descricao · tipo (tarefa|suporte|cobranca|comercial) · prioridade (baixa|media|alta|urgente)
                       · status (a_fazer|fazendo|aguardando|feita) · prazo · responsavel_id
                       · projeto_id? · etapa_id? · conta_id? · oportunidade_id? · origem (manual|automacao)

gestao.documentos      tipo (contrato|proposta|tecnico|outro) · nome · caminho_storage · tamanho · versao
                       · conta_id? · oportunidade_id? · projeto_id?

gestao.lancamentos     tipo (receita|despesa) · categoria · descricao · valor · competencia · vencimento
                       · pago_em · conta_id? · cobranca_id? (mensalidade paga gera receita sozinha)

gestao.historico       entidade (conta|oportunidade|projeto|tarefa|...) · entidade_id · tipo
                       (nota|ligacao|reuniao|email|whatsapp|mudanca|sistema) · texto · dados jsonb · autor_id · criado_em
```

**Histórico em dois níveis:**
- `interno.auditoria`, que já existe, continua registrando **toda alteração** (quem, quando, o quê, antes e depois), para segurança e rastreio.
- `gestao.historico` é a **linha do tempo do relacionamento**, a que aparece na tela do cliente: notas, ligações, reuniões, mudanças de etapa e eventos automáticos ("primeiro pendrive enviado", "mensalidade de março paga").

## 5. O fluxo integrado: do lead ao cliente em operação

```
Site / app / cadastro manual
   │  (automático) lead do site → conta "lead" + oportunidade "novo" + tarefa "responder em 24 h"
   ▼
Oportunidade  novo → qualificado → demonstração → proposta (PDF) → negociação
   │
   ▼  botão "Converter em venda" (uma tela de confirmação, uma transação)
   ├─ conta passa a "cliente"
   ├─ cria a organização no produto (public.organizacoes) e envia o convite ao produtor
   ├─ cria/ativa a assinatura (plano, ciclo, valor acordado, dia de vencimento)
   ├─ gera a primeira cobrança
   ├─ cria o projeto "Implantação" a partir do modelo, com etapas, tarefas, responsáveis e prazos
   ├─ vincula a proposta e o contrato em Documentos
   └─ registra tudo na linha do tempo do cliente
   ▼
Implantação   kickoff → cadastro de fazendas e talhões → primeiro envio → treinamento → reunião de 30 dias
   │  (automático) a etapa "primeiro envio" se conclui sozinha quando o produto recebe o 1º arquivo
   ▼
Operação contínua
   ├─ cobranças mensais geradas sozinhas; atraso vira tarefa do financeiro
   ├─ saúde do cliente calculada com dados do produto (último envio, máquinas ativas, alertas abertos)
   └─ sinais de risco viram tarefas de sucesso do cliente
```

Modelo inicial de implantação (editável na tela de modelos):

| Etapa | Tarefas | Prazo |
|---|---|---|
| Kickoff | Reunião de início; coletar marcas e monitores das máquinas | D+2 |
| Cadastro | Fazendas, talhões (contornos) e implementos | D+7 |
| Primeiro envio | Coletar e processar os dados das máquinas; conferir a qualidade | D+10 |
| Treinamento | Treinar o produtor e a equipe; configurar alertas e o resumo semanal | D+15 |
| Acompanhamento | Reunião de resultados de 30 dias | D+30 |

## 6. Automações (worker, tarefas periódicas)

Somente as que poupam trabalho real:

| # | Gatilho | Ação |
|---|---|---|
| 1 | Novo contato no site | Conta (lead), oportunidade e tarefa "responder em 24 h" para o responsável comercial |
| 2 | Cliente pede plano dentro do app (`pedidos_assinatura`) | Oportunidade de upgrade e tarefa para o comercial |
| 3 | Oportunidade convertida | O pacote do item 5 (cliente, organização, assinatura, cobrança, projeto e documentos) |
| 4 | Dia 1 de cada mês | Cobranças do mês para as assinaturas ativas |
| 5 | Cobrança vence em 3 dias / venceu | Aviso por e-mail e, se venceu, tarefa para o financeiro |
| 6 | Teste (trial) termina em 3 dias | Tarefa para o comercial |
| 7 | Cliente ativo sem envio há 14 dias | Tarefa de sucesso do cliente ("cliente esfriando") |
| 8 | Primeiro arquivo processado de um cliente em implantação | Conclui a etapa "Primeiro envio" e registra na linha do tempo |
| 9 | Todo dia às 7 h | E-mail para cada colaborador com as tarefas do dia, atrasadas e vencimentos |

## 7. Telas

| Módulo | Telas | Destaques |
|---|---|---|
| **Início (dashboard)** | Uma tela | Minhas tarefas de hoje e atrasadas; funil (valor por etapa); MRR, clientes ativos, novos no mês; implantações em andamento com % concluído; cobranças vencidas; clientes em risco |
| **Comercial** | Funil (kanban por etapa), lista de leads, oportunidade | Arrastar entre etapas; proposta em PDF a partir do plano; botão "Converter em venda" |
| **Clientes** | Lista, ficha do cliente | Ficha com abas: resumo, linha do tempo, pessoas, assinatura e cobranças, projetos e tarefas, documentos, **uso do produto** (máquinas, último envio, alertas) e atalho para abrir o painel do cliente |
| **Projetos** | Lista, projeto, modelos | Etapas com tarefas, responsável e prazo; barra de progresso |
| **Tarefas** | Minhas tarefas, quadro da equipe | Lista e kanban; filtros por responsável, prioridade, cliente e prazo; criação rápida de qualquer tela |
| **Assinaturas** | Lista, detalhe | Plano, valor, vencimento, situação; ações ativar, suspender e cancelar, que agem no produto |
| **Documentos** | Biblioteca | Envio, versão e filtro por cliente e tipo; também aparecem dentro da ficha do cliente e do projeto |
| **Financeiro** | Lançamentos, indicadores | Receitas e despesas por mês, resultado, a receber e vencidos, MRR e churn; exportação para planilha |
| **Configurações** | Equipe e permissões, modelos, categorias | Convite de colaborador reaproveitando o fluxo atual |

Itens transversais: busca global (cliente, oportunidade, tarefa), atalho "nova tarefa" e layout responsivo com o menu lateral recolhido no celular, como no painel atual.

## 8. Permissões

Para 1 a 5 pessoas, **papel com ajuste por módulo** basta; não é preciso regra por registro.

| Papel | Comercial | Clientes | Projetos/Tarefas | Assinaturas | Documentos | Financeiro | Configurações |
|---|---|---|---|---|---|---|---|
| admin | editar | editar | editar | editar | editar | editar | editar |
| comercial | editar | editar | editar | ler | editar | — | — |
| operacao | ler | editar | editar | ler | editar | — | — |
| financeiro | ler | ler | ler | editar | editar | editar | — |

O papel define o padrão, e `permissoes` no colaborador permite exceções. Um colaborador pode ter mais de um papel: vale o maior nível de cada módulo. A verificação acontece no backend (`exigir_os(Modulo.FINANCEIRO, Nivel.EDITAR)`), seguindo o mesmo padrão do `exigir(Permissao.X)` atual. Toda escrita passa pela auditoria.

Equipe inicial: CEO = `admin`; COO = `operacao` + `financeiro`; vendas = `comercial`; 2 backend e 1 frontend = `operacao`.

## 9. Fases (entregas incrementais)

Cada fase vai para produção e já é usada no dia a dia antes da próxima começar.

| Fase | Entrega | O que passa a funcionar |
|---|---|---|
| **0. Fundação** | Schema `gestao`, colaboradores e permissões, `gestao.historico`, rotas `/os/*` protegidas, segunda entrada do frontend com layout e menu, deploy em `os.sistemaserrano.com.br` | A equipe entra no OS com o login atual |
| **1. Clientes e CRM** | Contas, pessoas, oportunidades (kanban), linha do tempo; importação dos contatos do site e das organizações que já usam o produto; automações 1 e 2 | Nenhum lead se perde; todo cliente com histórico |
| **2. Tarefas e projetos** | Tarefas, projetos, etapas, modelos; **conversão em venda** (sem cobrança ainda); automações 3, 8 e 9; dashboard v1 | O fluxo venda → implantação roda sozinho |
| **3. Assinaturas e financeiro** | Campos novos em `assinaturas`, cobranças, lançamentos, indicadores (MRR, resultado, vencidos); automações 4, 5 e 6 | Ninguém esquece de cobrar; a empresa sabe o resultado do mês |
| **4. Documentos e propostas** | Biblioteca, vínculo por cliente e projeto, proposta em PDF gerada a partir do plano | Contrato e proposta a um clique da ficha |
| **5. Saúde do cliente** | Indicadores de uso do produto na ficha e no dashboard; automação 7 | O time age antes do cliente cancelar |

## 10. O que fica de fora (por enquanto)

Emissão de nota fiscal, boleto ou Pix automático (a cobrança começa com baixa manual; um gateway como Asaas pode entrar depois da fase 3), contabilidade e conciliação bancária, chat interno, Gantt, cliente de e-mail embutido, aplicativo nativo e permissões por registro. Tudo isso pode ser acrescentado sem mudar o modelo acima.

## 11. Decisões em aberto

Decidido: mesmo repositório (OS como módulo); COO com operação e financeiro.

1. Visibilidade do repositório: ele é público. Recomendado torná-lo privado antes da fase 1 (dados e regras comerciais).
2. Subdomínio: proposto `os.sistemaserrano.com.br` (já configurado em `frontend/wrangler.os.jsonc`).
3. A cobrança será manual no início (recomendado) ou já com gateway?
4. O modelo de implantação da seção 5 representa o processo real?

## 12. Fase 0: o que foi entregue

- Migration `20261209000000_os_fundacao.sql`: schema `gestao`, `gestao.colaboradores`, `gestao.historico`, função `gestao.usuario_livre_por_email` e índice da auditoria interna.
- Backend: papéis e matriz (`domain/gestao/acesso.py`), serviço de colaboradores e linha do tempo, rotas `/api/v1/os/{eu,papeis,colaboradores,historico,auditoria}`; o middleware passa a auditar as mutações do OS (`recurso_tipo = os.<recurso>`).
- CLI: `sistemacampero os colaborador --email … --nome … --papel admin` (primeiro administrador) e `sistemacampero os equipe`.
- Frontend: `frontend/os.html` + `src/os/` (login, menu por permissão, Início, Configurações com Equipe, Permissões e Auditoria). `npm run dev:os` (porta 5174) e `npm run build:os` (`dist-os/`).
- Testes: `tests/unit/test_gestao_acesso.py` e `tests/integracao/test_gestao.py`.

Para publicar (exige aprovação): aplicar a migration no banco de produção, cadastrar o primeiro admin pelo CLI, incluir `https://os.sistemaserrano.com.br` em `CORS_ORIGENS` da API, publicar `dist-os` com `wrangler deploy --config wrangler.os.jsonc` e apontar o subdomínio na Cloudflare.

## 13. Fase 1: clientes e comercial

- Migration `20261210000000_os_crm.sql`:
  - `gestao.contas`: lead e cliente na mesma tabela, com estágio `lead → negociacao → cliente → inativo`. O vínculo único `organizacao_id` liga a conta à fazenda do app;
  - `gestao.pessoas`: contatos da conta, com um principal;
  - `gestao.oportunidades`: funil `novo → qualificado → demonstracao → proposta → negociacao → ganha | perdida`, com motivo obrigatório na perda;
  - funções de leitura do produto (`gestao.organizacoes_produto`, `gestao.pedidos_sem_oportunidade`). Elas leem plano, uso e pedidos de todas as fazendas sem abrir o RLS do produto.
- Regras (`domain/gestao/crm.py`):
  - oportunidade ganha faz a conta virar cliente;
  - um lead que avança no funil passa a "em negociação";
  - cliente não regride por causa do funil;
  - CPF e CNPJ são guardados só com os dígitos;
  - o valor ponderado do funil usa a chance de cada etapa.
- Automações (worker, a cada 5 minutos, e botão "Buscar novos leads"):
  - contato novo do formulário do site cria conta, contato principal e oportunidade;
  - pedido de plano feito no app cria uma oportunidade em "qualificado", com o valor do plano, na conta da fazenda (que é criada se não existir).
  Os dois caminhos são idempotentes e registram tudo na linha do tempo.
- Rotas:
  - contas: `/os/contas` (lista com filtro e busca, ficha, edição), `/os/contas/{id}/pessoas` e `/os/pessoas/{id}`;
  - comercial: `/os/funil`, `/os/oportunidades`, `/os/comercial/importar`;
  - apoio: `/os/planos`, `/os/produto/organizacoes`, `/os/responsaveis`, `/os/resumo`.
- Telas:
  - **Clientes:** lista com estágios e busca; ficha com dados, contatos, oportunidades, uso do app (plano, máquinas, envios, alertas) e linha do tempo para registrar ligação, WhatsApp, reunião e nota.
  - **Comercial:** funil em colunas, que se arrasta no computador e rola para o lado no celular; indicadores (em aberto, potencial, previsão ponderada, ganhas); gaveta da oportunidade com etapa, ganhou/perdeu e linha do tempo.
  - **Início:** números do comercial e pendências (leads sem responsável, previsão vencida).
- Fica para a fase 2: ao ganhar, criar sozinho o projeto de implantação. Fica para a fase 3: criar a assinatura e as cobranças.
