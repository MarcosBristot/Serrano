-- Serrano OS · Documentos: arquivos (com versões) e páginas de texto do time.
--
-- Um documento é um arquivo (contrato, proposta, nota, apresentação) ou uma página escrita no
-- próprio OS (procedimento, manual, política). Arquivos guardam todas as versões enviadas; o
-- conteúdo fica no Storage (bucket ``os-documentos``), nunca no banco. ``restrito`` limita a
-- leitura a administradores e a quem criou. ``validade`` gera aviso antes de vencer.

create table gestao.documentos (
    id              uuid primary key default gen_random_uuid(),
    titulo          text not null check (char_length(titulo) between 2 and 200),
    tipo            text not null check (tipo in ('arquivo', 'pagina')),
    pasta           text not null default 'geral' check (
        pasta in ('geral', 'contratos', 'propostas', 'financeiro', 'juridico', 'processos',
                  'tecnico', 'marketing', 'pessoas')
    ),
    descricao       text check (char_length(descricao) <= 2000),
    conteudo        text check (char_length(conteudo) <= 200000),
    conta_id        uuid references gestao.contas (id) on delete set null,
    projeto_id      uuid references gestao.projetos (id) on delete set null,
    validade        date,
    restrito        boolean not null default false,
    versao_atual    integer not null default 0,
    criado_por      uuid references gestao.colaboradores (id) on delete set null,
    atualizado_por  uuid references gestao.colaboradores (id) on delete set null,
    criado_em       timestamptz not null default now(),
    atualizado_em   timestamptz not null default now()
);
create index documentos_pasta_idx on gestao.documentos (pasta, atualizado_em desc);
create index documentos_conta_idx on gestao.documentos (conta_id) where conta_id is not null;
create index documentos_projeto_idx on gestao.documentos (projeto_id) where projeto_id is not null;
create index documentos_validade_idx on gestao.documentos (validade) where validade is not null;
create trigger documentos_atualizado_em before update on gestao.documentos
    for each row execute function interno.tocar_atualizado_em();

create table gestao.documento_versoes (
    id              uuid primary key default gen_random_uuid(),
    documento_id    uuid not null references gestao.documentos (id) on delete cascade,
    numero          integer not null check (numero > 0),
    nome_arquivo    text not null check (char_length(nome_arquivo) between 1 and 255),
    content_type    text not null,
    tamanho         bigint not null check (tamanho >= 0),
    sha256          text not null,
    caminho         text not null,
    nota            text check (char_length(nota) <= 500),
    enviado_por     uuid references gestao.colaboradores (id) on delete set null,
    criado_em       timestamptz not null default now(),
    unique (documento_id, numero)
);

do $$
declare
    t text;
begin
    foreach t in array array['documentos', 'documento_versoes'] loop
        execute format('alter table gestao.%I enable row level security', t);
        execute format(
            'create policy %I on gestao.%I for all to campero_backend using (true) with check (true)',
            t || '_backend', t
        );
    end loop;
    -- Bucket privado (só em bancos com o Storage do Supabase; em casa o storage é disco local).
    if exists (select from pg_namespace where nspname = 'storage') then
        insert into storage.buckets (id, name, public, file_size_limit)
        values ('os-documentos', 'os-documentos', false, 52428800)
        on conflict (id) do nothing;
    end if;
end
$$;

grant select, insert, update, delete on gestao.documentos, gestao.documento_versoes
    to campero_backend, service_role;
