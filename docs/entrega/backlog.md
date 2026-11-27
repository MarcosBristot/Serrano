# Backlog e gestão das atividades

A equipe trabalha com **pull requests no GitHub**: cada entrega é uma branch, passa pelo CI
(qualidade, testes, segurança e imagem) e só então entra na `main`. O histórico completo está em
[Pull requests](https://github.com/MarcosBristot/Serrano/pulls?q=is%3Apr) e as decisões técnicas em
[`docs/adr`](../adr).

## Concluído

| # | Entrega | Data | PR |
|---|---|---|---|
| 1 | README estruturado e modelo de ADR | 15/09/2026 | [#1](https://github.com/MarcosBristot/Serrano/pull/1) |
| 2 | Ambiente com `uv` | 16/09/2026 | [#3](https://github.com/MarcosBristot/Serrano/pull/3) |
| 3 | Dados de telemetria de exemplo e validação | 21 e 22/09/2026 | [#4](https://github.com/MarcosBristot/Serrano/pull/4), [#5](https://github.com/MarcosBristot/Serrano/pull/5) |
| 4 | Organização do código | 05/10/2026 | [#6](https://github.com/MarcosBristot/Serrano/pull/6) |
| 5 | **Backend v1 (M1 a M9)**: fundação, leitor John Deere, ingestão assíncrona, cadastro e geo, KPIs, alertas, equipe, exportação, operação | 22/10/2026 | [#7](https://github.com/MarcosBristot/Serrano/pull/7) |
| 6 | Configuração no Supabase real (RLS do schema interno, deploy e testes) | 28/10/2026 | [#8](https://github.com/MarcosBristot/Serrano/pull/8) |
| 7 | Painel do cliente, site e rota de contatos | 28/10/2026 | [#9](https://github.com/MarcosBristot/Serrano/pull/9) |
| 8 | Site, documentos legais e conformidade LGPD | 17/11/2026 | [#10](https://github.com/MarcosBristot/Serrano/pull/10) |
| 9 | Direitos do titular (LGPD) e registros de acesso (Marco Civil) | 17/11/2026 | [#11](https://github.com/MarcosBristot/Serrano/pull/11) |
| 10 | Carga do pendrive inteiro e talhão do monitor nas métricas | 17/11/2026 | [#12](https://github.com/MarcosBristot/Serrano/pull/12) |
| 11 | Jornadas de trabalho, banco enxuto e tela inicial do produtor | 17/11/2026 | [#13](https://github.com/MarcosBristot/Serrano/pull/13) |
| 12 | Cadastro no painel, visual novo e publicação (Cloudflare Workers) | 18/11/2026 | [#14](https://github.com/MarcosBristot/Serrano/pull/14) |
| 13 | Site focado em telemetria | 18/11/2026 | [#15](https://github.com/MarcosBristot/Serrano/pull/15) |
| 14 | Upload de pendrive grande em partes | 18/11/2026 | [#16](https://github.com/MarcosBristot/Serrano/pull/16) |
| 15 | Planos e assinatura, página de integrações e qualidade dos dados | 18/11/2026 | [#17](https://github.com/MarcosBristot/Serrano/pull/17) |
| 16 | Túnel da Cloudflare em HTTP/2 | 18/11/2026 | [#18](https://github.com/MarcosBristot/Serrano/pull/18) |
| 17 | Leitor do monitor Trimble (Massey Ferguson) e aviso de formato desconhecido | 19/11/2026 | [#19](https://github.com/MarcosBristot/Serrano/pull/19) |
| 18 | Implemento padrão da máquina (área para monitores sem implemento) | 24/11/2026 | [#20](https://github.com/MarcosBristot/Serrano/pull/20) |
| 19 | Documentação técnica, versões em PDF e Word e revisão final | 26 e 27/11/2026 | [#21](https://github.com/MarcosBristot/Serrano/pull/21), [#22](https://github.com/MarcosBristot/Serrano/pull/22), [#23](https://github.com/MarcosBristot/Serrano/pull/23) |

**Validação em campo:** 2 fazendas piloto da região de Passo Fundo, com máquinas de marcas
diferentes (John Deere e Massey Ferguson) processadas a partir dos arquivos reais dos monitores e
exibidas com os mesmos indicadores.

## Próximas entregas

| Prioridade | Item | Justificativa |
|---|---|---|
| Alta | Planos comerciais (Essencial, Profissional, Completo e Grupo) no banco, no painel e no site, com limite de máquinas e de usuários por plano | Início da cobrança dos pilotos no 1º trimestre de 2027 |
| Alta | Primeiro conector com a plataforma online de uma fabricante (OAuth do produtor, sincronização agendada, mesma fila de processamento) | Primeira etapa para eliminar o envio manual de arquivos |
| Alta | Limite de descompactação do zip (hoje 4 GB) alinhado ao limite de envio (10 GB) | Evitar recusa de arquivos muito grandes na abertura |
| Alta | E-mail transacional (redefinição de senha e alertas) | Hoje configurável apenas por SMTP, sem provedor em produção |
| Alta | Servidor dedicado ou nuvem para a produção | Maior disponibilidade com a entrada de clientes pagantes |
| Média | Política de retenção do arquivo bruto | Controle do crescimento do armazenamento |
| Média | Conta de demonstração com dados de exemplo | Apresentação do painel a novos clientes |
| Média | Dados da empresa no site (CNPJ e endereço) | Formalização |
| Média | Autenticação em dois fatores para administradores das contas | Segurança |
| Média | Upload retomável | Conexões rurais instáveis interrompem envios grandes |
| Média | Leitores Case IH e New Holland | Ampliação das marcas atendidas (3º trimestre de 2027) |

## Em pesquisa

- Leitura de Case IH e New Holland (AFS, Intelliview), Climate FieldView e telemetria Stara e Jacto.
- APIs das plataformas online das fabricantes (autorização, limites de uso e formato dos dados de
  trabalho), para definir a ordem dos conectores.
- Modelos de aprendizado de máquina para previsão de consumo e detecção de anomalias (ver
  [inteligência](inteligencia.md)).
