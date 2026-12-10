-- Serrano OS · Financeiro: contas a pagar e a receber da Serrano.
--
-- Lançamento é uma receita ou despesa com valor (centavos), vencimento e situação. Pagar um
-- lançamento recorrente cria o do próximo período. Categorias são editáveis; as iniciais cobrem
-- o dia a dia de uma empresa de software.

create table gestao.categorias_financeiras (
    id        uuid primary key default gen_random_uuid(),
    nome      text not null check (char_length(nome) between 2 and 60),
    tipo      text not null check (tipo in ('receita', 'despesa')),
    ativo     boolean not null default true,
    unique (tipo, nome)
);

insert into gestao.categorias_financeiras (tipo, nome) values
    ('receita', 'Assinaturas'), ('receita', 'Implantação'), ('receita', 'Serviços'),
    ('receita', 'Investimento'), ('receita', 'Outras receitas'),
    ('despesa', 'Nuvem e infraestrutura'), ('despesa', 'Ferramentas e software'),
    ('despesa', 'Pessoal'), ('despesa', 'Impostos'), ('despesa', 'Marketing'),
    ('despesa', 'Escritório'), ('despesa', 'Contabilidade e jurídico'),
    ('despesa', 'Viagens'), ('despesa', 'Outras despesas');

create table gestao.lancamentos (
    id               uuid primary key default gen_random_uuid(),
    tipo             text not null check (tipo in ('receita', 'despesa')),
    descricao        text not null check (char_length(descricao) between 2 and 200),
    valor_centavos   bigint not null check (valor_centavos > 0),
    vencimento       date not null,
    status           text not null default 'pendente'
        check (status in ('pendente', 'pago', 'cancelado')),
    pago_em          date,
    categoria_id     uuid references gestao.categorias_financeiras (id) on delete set null,
    conta_id         uuid references gestao.contas (id) on delete set null,
    forma            text check (
        forma in ('pix', 'boleto', 'cartao', 'transferencia', 'dinheiro', 'debito', 'outro')
    ),
    recorrencia      text check (recorrencia in ('mensal', 'trimestral', 'anual')),
    origem_id        uuid references gestao.lancamentos (id) on delete set null,
    observacao       text check (char_length(observacao) <= 2000),
    criado_por       uuid references gestao.colaboradores (id) on delete set null,
    criado_em        timestamptz not null default now(),
    atualizado_em    timestamptz not null default now(),
    check ((status = 'pago') = (pago_em is not null))
);
create index lancamentos_vencimento_idx on gestao.lancamentos (vencimento, tipo);
create index lancamentos_pendentes_idx on gestao.lancamentos (vencimento)
    where status = 'pendente';
create index lancamentos_conta_idx on gestao.lancamentos (conta_id) where conta_id is not null;
create trigger lancamentos_atualizado_em before update on gestao.lancamentos
    for each row execute function interno.tocar_atualizado_em();

do $$
declare
    t text;
begin
    foreach t in array array['categorias_financeiras', 'lancamentos'] loop
        execute format('alter table gestao.%I enable row level security', t);
        execute format(
            'create policy %I on gestao.%I for all to campero_backend using (true) with check (true)',
            t || '_backend', t
        );
    end loop;
end
$$;

grant select, insert, update, delete on gestao.categorias_financeiras, gestao.lancamentos
    to campero_backend, service_role;
