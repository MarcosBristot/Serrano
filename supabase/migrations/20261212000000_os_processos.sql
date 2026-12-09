-- Serrano OS · Processos: modelos reutilizáveis de trabalho do time.
--
-- Um modelo ("Implantação de cliente", "Fechamento do mês", "Contratação") é uma lista de etapas
-- com responsável padrão, prazo relativo (dias após o início) e checklist. Iniciar um processo cria
-- um projeto com uma tarefa por etapa, já atribuída e com prazo, e avisa cada responsável.

create table gestao.modelos_processo (
    id             uuid primary key default gen_random_uuid(),
    nome           text not null check (char_length(nome) between 2 and 120),
    descricao      text check (char_length(descricao) <= 5000),
    cor            text not null default 'broto'
        check (cor in ('broto', 'trigo', 'ceu', 'rosa', 'terra', 'violeta')),
    ativo          boolean not null default true,
    criado_por     uuid references gestao.colaboradores (id) on delete set null,
    criado_em      timestamptz not null default now(),
    atualizado_em  timestamptz not null default now()
);
create trigger modelos_processo_atualizado_em before update on gestao.modelos_processo
    for each row execute function interno.tocar_atualizado_em();

create table gestao.modelo_etapas (
    id              uuid primary key default gen_random_uuid(),
    modelo_id       uuid not null references gestao.modelos_processo (id) on delete cascade,
    ordem           int not null default 0,
    titulo          text not null check (char_length(titulo) between 2 and 200),
    descricao       text check (char_length(descricao) <= 5000),
    -- nulo = o responsável do projeto que for iniciado
    responsavel_id  uuid references gestao.colaboradores (id) on delete set null,
    dias_prazo      int check (dias_prazo between 0 and 365),
    prioridade      text not null default 'media'
        check (prioridade in ('baixa', 'media', 'alta', 'urgente')),
    itens           text[] not null default '{}' check (cardinality(itens) <= 50)
);
create index modelo_etapas_modelo_idx on gestao.modelo_etapas (modelo_id, ordem);

alter table gestao.projetos
    add column modelo_id uuid references gestao.modelos_processo (id) on delete set null;

do $$
declare
    t text;
begin
    foreach t in array array['modelos_processo', 'modelo_etapas'] loop
        execute format('alter table gestao.%I enable row level security', t);
        execute format(
            'create policy %I on gestao.%I for all to campero_backend using (true) with check (true)',
            t || '_backend', t
        );
    end loop;
end
$$;

grant select, insert, update, delete on gestao.modelos_processo, gestao.modelo_etapas
    to campero_backend, service_role;

-- Atividades do time: o histórico é lido por autor e por data, além de por entidade.
create index historico_autor_idx on gestao.historico (autor_id, id desc);
