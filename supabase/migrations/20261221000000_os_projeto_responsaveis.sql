-- Bolicho: um projeto pode ter mais de uma pessoa responsável.
-- gestao.projetos.responsavel_id continua sendo a primeira da lista (dono padrão das tarefas novas
-- e das etapas de processo); esta tabela guarda todas, na ordem escolhida.
create table gestao.projeto_responsaveis (
    projeto_id      uuid not null references gestao.projetos (id) on delete cascade,
    colaborador_id  uuid not null references gestao.colaboradores (id) on delete cascade,
    ordem           smallint not null default 0,
    criado_em       timestamptz not null default now(),
    primary key (projeto_id, colaborador_id)
);
create index projeto_responsaveis_colaborador_idx
    on gestao.projeto_responsaveis (colaborador_id);

insert into gestao.projeto_responsaveis (projeto_id, colaborador_id)
select id, responsavel_id from gestao.projetos where responsavel_id is not null;

alter table gestao.projeto_responsaveis enable row level security;
create policy projeto_responsaveis_backend on gestao.projeto_responsaveis
    for all to campero_backend using (true) with check (true);
grant select, insert, update, delete on gestao.projeto_responsaveis
    to campero_backend, service_role;
