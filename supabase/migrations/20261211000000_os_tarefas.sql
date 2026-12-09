-- Serrano OS · Fase 2: gestão do time (projetos, tarefas, checklist, recorrência e notificações).
--
-- Tarefa é a unidade de trabalho do time: alguém cria, alguém é responsável, tem prazo e status.
-- Pode pertencer a um projeto (agrupador: "Implantação Fazenda X", "Site novo", "Rotina financeira")
-- e/ou apontar para uma conta ou oportunidade do CRM. Comentários e histórico ficam em
-- gestao.historico (entidade 'tarefa' / 'projeto'), como no resto do OS.

create table gestao.projetos (
    id              uuid primary key default gen_random_uuid(),
    nome            text not null check (char_length(nome) between 2 and 120),
    descricao       text check (char_length(descricao) <= 5000),
    status          text not null default 'ativo'
        check (status in ('ativo', 'pausado', 'concluido', 'arquivado')),
    cor             text not null default 'broto'
        check (cor in ('broto', 'trigo', 'ceu', 'rosa', 'terra', 'violeta')),
    responsavel_id  uuid references gestao.colaboradores (id) on delete set null,
    conta_id        uuid references gestao.contas (id) on delete set null,
    prazo           date,
    criado_por      uuid references gestao.colaboradores (id) on delete set null,
    criado_em       timestamptz not null default now(),
    atualizado_em   timestamptz not null default now()
);
create index projetos_status_idx on gestao.projetos (status, atualizado_em desc);
create trigger projetos_atualizado_em before update on gestao.projetos
    for each row execute function interno.tocar_atualizado_em();

create table gestao.tarefas (
    id               uuid primary key default gen_random_uuid(),
    titulo           text not null check (char_length(titulo) between 2 and 200),
    descricao        text check (char_length(descricao) <= 10000),
    status           text not null default 'a_fazer'
        check (status in ('a_fazer', 'fazendo', 'revisao', 'feito', 'cancelada')),
    prioridade       text not null default 'media'
        check (prioridade in ('baixa', 'media', 'alta', 'urgente')),
    responsavel_id   uuid references gestao.colaboradores (id) on delete set null,
    projeto_id       uuid references gestao.projetos (id) on delete set null,
    conta_id         uuid references gestao.contas (id) on delete set null,
    oportunidade_id  uuid references gestao.oportunidades (id) on delete set null,
    prazo            date,
    etiquetas        text[] not null default '{}',
    -- Recorrência: ao concluir, nasce a próxima com o prazo avançado (sem tarefa agendada).
    recorrencia      text check (recorrencia in ('diaria', 'semanal', 'quinzenal', 'mensal')),
    origem_id        uuid references gestao.tarefas (id) on delete set null,
    concluida_em     timestamptz,
    criado_por       uuid references gestao.colaboradores (id) on delete set null,
    criado_em        timestamptz not null default now(),
    atualizado_em    timestamptz not null default now()
);
create index tarefas_responsavel_idx on gestao.tarefas (responsavel_id, status, prazo);
create index tarefas_projeto_idx on gestao.tarefas (projeto_id, status);
create index tarefas_conta_idx on gestao.tarefas (conta_id) where conta_id is not null;
create index tarefas_abertas_prazo_idx on gestao.tarefas (prazo)
    where status not in ('feito', 'cancelada');
create trigger tarefas_atualizado_em before update on gestao.tarefas
    for each row execute function interno.tocar_atualizado_em();

-- Checklist da tarefa ("1. conferir o pendrive  2. subir no app  3. avisar o cliente").
create table gestao.tarefa_itens (
    id         uuid primary key default gen_random_uuid(),
    tarefa_id  uuid not null references gestao.tarefas (id) on delete cascade,
    texto      text not null check (char_length(texto) between 1 and 300),
    feito      boolean not null default false,
    ordem      integer not null default 0,
    criado_em  timestamptz not null default now()
);
create index tarefa_itens_tarefa_idx on gestao.tarefa_itens (tarefa_id, ordem);

-- Avisos para cada colaborador: tarefa atribuída, comentário, conclusão, prazo vencendo.
create table gestao.notificacoes (
    id              bigint generated always as identity primary key,
    colaborador_id  uuid not null references gestao.colaboradores (id) on delete cascade,
    tipo            text not null check (tipo ~ '^[a-z_]{2,40}$'),
    texto           text not null check (char_length(texto) between 1 and 500),
    link            text check (char_length(link) <= 300),
    autor_id        uuid references gestao.colaboradores (id) on delete set null,
    chave           text,  -- evita aviso repetido (ex.: prazo de hoje da tarefa X)
    lida_em         timestamptz,
    criado_em       timestamptz not null default now(),
    unique (colaborador_id, chave)
);
create index notificacoes_pendentes_idx on gestao.notificacoes (colaborador_id, id desc)
    where lida_em is null;
create index notificacoes_colaborador_idx on gestao.notificacoes (colaborador_id, id desc);

do $$
declare
    t text;
begin
    foreach t in array array['projetos', 'tarefas', 'tarefa_itens', 'notificacoes'] loop
        execute format('alter table gestao.%I enable row level security', t);
        execute format(
            'create policy %I on gestao.%I for all to campero_backend using (true) with check (true)',
            t || '_backend', t
        );
    end loop;
end
$$;

grant select, insert, update, delete
    on gestao.projetos, gestao.tarefas, gestao.tarefa_itens, gestao.notificacoes
    to campero_backend, service_role;
grant usage on all sequences in schema gestao to campero_backend, service_role;
