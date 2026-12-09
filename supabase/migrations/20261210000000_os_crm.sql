-- Serrano OS · Fase 1: clientes e CRM.
--
-- Lead e cliente são a mesma "conta" em estágios diferentes: o histórico não se perde
-- na conversão. A conta pode apontar para a organização do produto (organizacao_id), e é
-- por esse vínculo que o OS enxerga plano, assinatura e uso de cada cliente.

create table gestao.contas (
    id               uuid primary key default gen_random_uuid(),
    nome             text not null check (char_length(nome) between 2 and 160),
    documento        text check (char_length(documento) <= 20),  -- CPF ou CNPJ
    email            text check (char_length(email) <= 254),
    telefone         text check (char_length(telefone) <= 40),
    cidade           text check (char_length(cidade) <= 80),
    uf               text check (uf ~ '^[A-Z]{2}$'),
    hectares         integer check (hectares between 0 and 10000000),
    maquinas         integer check (maquinas between 0 and 100000),
    marcas           text[] not null default '{}',
    estagio          text not null default 'lead'
        check (estagio in ('lead', 'negociacao', 'cliente', 'inativo')),
    origem           text not null default 'outro'
        check (origem in ('site', 'indicacao', 'evento', 'prospeccao', 'app', 'outro')),
    observacoes      text check (char_length(observacoes) <= 5000),
    responsavel_id   uuid references gestao.colaboradores (id) on delete set null,
    organizacao_id   uuid unique references public.organizacoes (id) on delete set null,
    contato_site_id  uuid unique references interno.contatos (id) on delete set null,
    criado_por       uuid references gestao.colaboradores (id) on delete set null,
    criado_em        timestamptz not null default now(),
    atualizado_em    timestamptz not null default now()
);
create index contas_estagio_idx on gestao.contas (estagio, atualizado_em desc);
create index contas_responsavel_idx on gestao.contas (responsavel_id);
create trigger contas_atualizado_em before update on gestao.contas
    for each row execute function interno.tocar_atualizado_em();

-- Pessoas de contato da conta (produtor, gerente, agrônomo, financeiro...).
create table gestao.pessoas (
    id         uuid primary key default gen_random_uuid(),
    conta_id   uuid not null references gestao.contas (id) on delete cascade,
    nome       text not null check (char_length(nome) between 2 and 120),
    cargo      text check (char_length(cargo) <= 80),
    telefone   text check (char_length(telefone) <= 40),
    email      text check (char_length(email) <= 254),
    principal  boolean not null default false,
    criado_em  timestamptz not null default now()
);
create index pessoas_conta_idx on gestao.pessoas (conta_id);

create table gestao.oportunidades (
    id                    uuid primary key default gen_random_uuid(),
    conta_id              uuid not null references gestao.contas (id) on delete cascade,
    titulo                text not null check (char_length(titulo) between 2 and 160),
    etapa                 text not null default 'novo' check (etapa in (
        'novo', 'qualificado', 'demonstracao', 'proposta', 'negociacao', 'ganha', 'perdida'
    )),
    plano_codigo          text references public.planos (codigo),
    ciclo                 text check (ciclo in ('mensal', 'anual')),
    maquinas              integer check (maquinas between 0 and 100000),
    valor_mensal_centavos integer check (valor_mensal_centavos >= 0),
    previsao_fechamento   date,
    motivo_perda          text check (char_length(motivo_perda) <= 500),
    origem                text not null default 'outro'
        check (origem in ('site', 'indicacao', 'evento', 'prospeccao', 'app', 'outro')),
    responsavel_id        uuid references gestao.colaboradores (id) on delete set null,
    pedido_assinatura_id  uuid unique references public.pedidos_assinatura (id) on delete set null,
    fechada_em            timestamptz,
    criado_por            uuid references gestao.colaboradores (id) on delete set null,
    criado_em             timestamptz not null default now(),
    atualizado_em         timestamptz not null default now(),
    check (etapa <> 'perdida' or motivo_perda is not null)
);
create index oportunidades_etapa_idx on gestao.oportunidades (etapa, atualizado_em desc);
create index oportunidades_conta_idx on gestao.oportunidades (conta_id);
create trigger oportunidades_atualizado_em before update on gestao.oportunidades
    for each row execute function interno.tocar_atualizado_em();

do $$
declare
    t text;
begin
    foreach t in array array['contas', 'pessoas', 'oportunidades'] loop
        execute format('alter table gestao.%I enable row level security', t);
        execute format(
            'create policy %I on gestao.%I for all to campero_backend using (true) with check (true)',
            t || '_backend', t
        );
    end loop;
end
$$;

grant select, insert, update on gestao.contas to campero_backend;
grant select, insert, update, delete on gestao.pessoas, gestao.oportunidades to campero_backend;
grant select, insert, update, delete on gestao.contas, gestao.pessoas, gestao.oportunidades
    to service_role;

-- ------------------------------------------------------------------ leitura do produto
-- As tabelas do produto têm RLS por organização (app_org_atual). O OS precisa ver todas,
-- só para leitura e só destes campos: funções security definer, executáveis pelo backend.

-- Organizações do produto com plano, situação e uso (para vincular e para a ficha).
create or replace function gestao.organizacoes_produto(p_org uuid default null)
returns table (
    organizacao_id uuid, nome text, slug text, criado_em timestamptz,
    plano_codigo text, plano_nome text, status text, fim timestamptz,
    maquinas_ativas bigint, envios bigint, ultimo_envio_em timestamptz,
    alertas_abertos bigint, usuarios bigint, conta_id uuid
)
language sql stable security definer
set search_path = ''
as $$
    select o.id, o.nome, o.slug, o.criado_em,
           a.plano_codigo, p.nome, a.status, a.fim,
           (select count(*) from public.maquinas m where m.organizacao_id = o.id and m.ativa),
           (select count(*) from public.arquivos_brutos b
             where b.organizacao_id = o.id and b.arquivo_pai_id is null),
           (select max(b.criado_em) from public.arquivos_brutos b where b.organizacao_id = o.id),
           (select count(*) from public.alertas l where l.organizacao_id = o.id and l.status = 'aberto'),
           (select count(*) from public.membros mb where mb.organizacao_id = o.id),
           (select c.id from gestao.contas c where c.organizacao_id = o.id)
    from public.organizacoes o
    left join public.assinaturas a on a.organizacao_id = o.id
    left join public.planos p on p.codigo = a.plano_codigo
    where p_org is null or o.id = p_org
    order by o.criado_em desc
$$;
revoke all on function gestao.organizacoes_produto(uuid) from public;
grant execute on function gestao.organizacoes_produto(uuid) to campero_backend, service_role;

-- Pedidos de plano feitos dentro do app que ainda não viraram oportunidade.
create or replace function gestao.pedidos_sem_oportunidade()
returns table (
    id uuid, organizacao_id uuid, organizacao_nome text, plano_codigo text, ciclo text,
    telefone text, mensagem text, criado_em timestamptz
)
language sql stable security definer
set search_path = ''
as $$
    select pa.id, pa.organizacao_id, o.nome, pa.plano_codigo, pa.ciclo, pa.telefone,
           pa.mensagem, pa.criado_em
    from public.pedidos_assinatura pa
    join public.organizacoes o on o.id = pa.organizacao_id
    where pa.status = 'aberto'
      and not exists (select 1 from gestao.oportunidades op where op.pedido_assinatura_id = pa.id)
    order by pa.criado_em
$$;
revoke all on function gestao.pedidos_sem_oportunidade() from public;
grant execute on function gestao.pedidos_sem_oportunidade() to campero_backend, service_role;
