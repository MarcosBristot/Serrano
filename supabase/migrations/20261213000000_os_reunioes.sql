-- Serrano OS · Reuniões do time: pauta, ata e encaminhamentos.
--
-- Encaminhamento é uma tarefa comum com reuniao_id: entra na lista de quem ficou responsável,
-- com aviso e prazo, e a reunião mostra o andamento de tudo que foi decidido nela.

create table gestao.reunioes (
    id               uuid primary key default gen_random_uuid(),
    titulo           text not null check (char_length(titulo) between 2 and 160),
    inicio           timestamptz not null,
    duracao_min      int not null default 60 check (duracao_min between 5 and 600),
    local            text check (char_length(local) <= 300),
    participantes    uuid[] not null default '{}',
    pauta            text check (char_length(pauta) <= 10000),
    ata              text check (char_length(ata) <= 50000),
    conta_id         uuid references gestao.contas (id) on delete set null,
    projeto_id       uuid references gestao.projetos (id) on delete set null,
    criado_por       uuid references gestao.colaboradores (id) on delete set null,
    criado_em        timestamptz not null default now(),
    atualizado_em    timestamptz not null default now()
);
create index reunioes_inicio_idx on gestao.reunioes (inicio desc);
create index reunioes_participantes_idx on gestao.reunioes using gin (participantes);
create trigger reunioes_atualizado_em before update on gestao.reunioes
    for each row execute function interno.tocar_atualizado_em();

alter table gestao.tarefas
    add column reuniao_id uuid references gestao.reunioes (id) on delete set null;
create index tarefas_reuniao_idx on gestao.tarefas (reuniao_id) where reuniao_id is not null;

alter table gestao.reunioes enable row level security;
create policy reunioes_backend on gestao.reunioes
    for all to campero_backend using (true) with check (true);
grant select, insert, update, delete on gestao.reunioes to campero_backend, service_role;
