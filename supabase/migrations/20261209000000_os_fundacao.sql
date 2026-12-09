-- Serrano OS · Fase 0: schema de gestão interna, colaboradores e linha do tempo.
--
-- O schema "gestao" é da operação da Serrano, não do cliente: só o backend acessa
-- (não fica exposto ao Data API, sem grant para anon/authenticated). A permissão por
-- módulo é verificada no código (domain/gestao/acesso.py); a RLS aqui só garante que
-- nenhum outro papel do banco leia os dados.

create schema if not exists gestao;
revoke all on schema gestao from public, anon, authenticated;
grant usage on schema gestao to campero_backend, service_role;

-- Colaborador da Serrano. Cadastrado pelo e-mail; o vínculo com o login (usuario_id)
-- acontece no primeiro acesso ao OS com aquele e-mail.
create table gestao.colaboradores (
    id               uuid primary key default gen_random_uuid(),
    usuario_id       uuid unique references auth.users (id) on delete set null,
    email            text not null unique check (email = lower(email) and char_length(email) <= 254),
    nome             text not null check (char_length(nome) between 2 and 120),
    papeis           text[] not null check (
        cardinality(papeis) > 0
        and papeis <@ array['admin', 'comercial', 'operacao', 'financeiro']::text[]
    ),
    -- Exceções ao padrão dos papéis: {"financeiro": "ler", "comercial": "nenhum", ...}
    permissoes       jsonb not null default '{}' check (jsonb_typeof(permissoes) = 'object'),
    ativo            boolean not null default true,
    ultimo_acesso_em timestamptz,
    criado_em        timestamptz not null default now(),
    atualizado_em    timestamptz not null default now()
);
create trigger colaboradores_atualizado_em before update on gestao.colaboradores
    for each row execute function interno.tocar_atualizado_em();

-- Linha do tempo do relacionamento (notas, ligações, mudanças de etapa, eventos automáticos).
-- A auditoria técnica de toda alteração continua em interno.auditoria.
create table gestao.historico (
    id          bigint generated always as identity primary key,
    entidade    text not null check (entidade ~ '^[a-z_]{2,40}$'),
    entidade_id text not null check (char_length(entidade_id) <= 64),
    tipo        text not null check (
        tipo in ('nota', 'ligacao', 'reuniao', 'email', 'whatsapp', 'mudanca', 'sistema')
    ),
    texto       text not null check (char_length(texto) between 1 and 5000),
    dados       jsonb not null default '{}',
    autor_id    uuid references gestao.colaboradores (id) on delete set null,
    criado_em   timestamptz not null default now()
);
create index historico_entidade_idx on gestao.historico (entidade, entidade_id, id desc);

do $$
declare
    t text;
begin
    foreach t in array array['colaboradores', 'historico'] loop
        execute format('alter table gestao.%I enable row level security', t);
        execute format(
            'create policy %I on gestao.%I for all to campero_backend using (true) with check (true)',
            t || '_backend', t
        );
    end loop;
end
$$;

grant select, insert, update on gestao.colaboradores to campero_backend;
grant select, insert on gestao.historico to campero_backend;  -- linha do tempo só acrescenta
grant select, insert, update, delete on all tables in schema gestao to service_role;
grant usage on all sequences in schema gestao to campero_backend, service_role;

-- Login já existente com o e-mail (o backend não lê auth.users diretamente).
create or replace function gestao.usuario_livre_por_email(p_email text) returns uuid
language sql stable security definer
set search_path = ''
as $$
    select u.id from auth.users u
    where lower(u.email) = lower(p_email)
      and not exists (select 1 from gestao.colaboradores c where c.usuario_id = u.id)
    limit 1
$$;
revoke all on function gestao.usuario_livre_por_email(text) from public;
grant execute on function gestao.usuario_livre_por_email(text) to campero_backend, service_role;

-- Auditoria do OS: ações sem organização (organizacao_id nulo), consultadas por rota.
create index if not exists auditoria_os_idx on interno.auditoria (id desc)
    where organizacao_id is null;
