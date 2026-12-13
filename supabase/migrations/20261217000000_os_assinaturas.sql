-- Serrano OS · Assinaturas: o contrato comercial de cada cliente (plano, valor, ciclo, vigência).
--
-- Não mexe no acesso ao app (public.assinaturas, que libera máquinas e usuários); aqui é o lado
-- comercial e financeiro. Cada cobrança vira um lançamento de receita no Financeiro, ligado à
-- assinatura; ``proxima_cobranca`` avança um ciclo a cada cobrança gerada.

create table gestao.assinaturas (
    id                  uuid primary key default gen_random_uuid(),
    conta_id            uuid not null references gestao.contas (id) on delete restrict,
    plano               text not null check (char_length(plano) between 2 and 80),
    valor_centavos      bigint not null check (valor_centavos >= 0),
    ciclo               text not null default 'mensal'
        check (ciclo in ('mensal', 'trimestral', 'semestral', 'anual')),
    status              text not null default 'ativa'
        check (status in ('teste', 'ativa', 'pausada', 'cancelada')),
    inicio              date not null,
    proxima_cobranca    date,
    fim                 date,
    maquinas            integer check (maquinas >= 0),
    forma               text check (
        forma in ('pix', 'boleto', 'cartao', 'transferencia', 'dinheiro', 'debito', 'outro')
    ),
    responsavel_id      uuid references gestao.colaboradores (id) on delete set null,
    observacao          text check (char_length(observacao) <= 2000),
    cancelada_em        date,
    motivo_cancelamento text check (char_length(motivo_cancelamento) <= 500),
    criado_por          uuid references gestao.colaboradores (id) on delete set null,
    criado_em           timestamptz not null default now(),
    atualizado_em       timestamptz not null default now(),
    check ((status = 'cancelada') = (cancelada_em is not null))
);
create index assinaturas_conta_idx on gestao.assinaturas (conta_id);
create index assinaturas_cobranca_idx on gestao.assinaturas (proxima_cobranca)
    where status in ('ativa', 'teste');
create trigger assinaturas_atualizado_em before update on gestao.assinaturas
    for each row execute function interno.tocar_atualizado_em();

alter table gestao.lancamentos
    add column assinatura_id uuid references gestao.assinaturas (id) on delete set null;
create unique index lancamentos_assinatura_venc_idx on gestao.lancamentos (assinatura_id, vencimento)
    where assinatura_id is not null;

alter table gestao.assinaturas enable row level security;
create policy assinaturas_backend on gestao.assinaturas for all to campero_backend
    using (true) with check (true);
grant select, insert, update, delete on gestao.assinaturas to campero_backend, service_role;
