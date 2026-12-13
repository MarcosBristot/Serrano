-- Site + Serrano OS · Campanhas: de onde vêm as visitas do site e quais contatos cada campanha trouxe.
--
-- Medição sem cookies e sem dados pessoais: cada visita guarda só a página, a campanha (UTM), o
-- domínio de onde veio e o tipo de aparelho. Para contar visitantes únicos no dia, a API guarda um
-- hash de (IP + navegador + sal do dia); o sal é sorteado a cada dia e apagado no dia seguinte, o que
-- torna impossível reconstruir quem visitou ou ligar visitas de dias diferentes.

create table interno.visitas_sal (
    dia date primary key,
    sal text not null
);
alter table interno.visitas_sal enable row level security;
create policy visitas_sal_backend on interno.visitas_sal for all to campero_backend
    using (true) with check (true);
grant select, insert, delete on interno.visitas_sal to campero_backend, service_role;

create table interno.visitas_site (
    id          bigint generated always as identity primary key,
    criado_em   timestamptz not null default now(),
    dia         date not null,
    visitante   text not null check (char_length(visitante) <= 32),
    pagina      text not null check (char_length(pagina) <= 200),
    fonte       text check (char_length(fonte) <= 60),
    meio        text check (char_length(meio) <= 60),
    campanha    text check (char_length(campanha) <= 100),
    conteudo    text check (char_length(conteudo) <= 100),
    referencia  text check (char_length(referencia) <= 120),
    celular     boolean not null default false
);
create index visitas_site_dia_idx on interno.visitas_site (dia);
create index visitas_site_campanha_idx on interno.visitas_site (fonte, campanha, dia);
alter table interno.visitas_site enable row level security;
create policy visitas_site_backend on interno.visitas_site for all to campero_backend
    using (true) with check (true);
grant select, insert, delete on interno.visitas_site to campero_backend, service_role;
grant usage on all sequences in schema interno to campero_backend, service_role;

-- O formulário guarda a campanha que trouxe a pessoa (a primeira da visita).
alter table interno.contatos
    add column fonte text check (char_length(fonte) <= 60),
    add column meio text check (char_length(meio) <= 60),
    add column campanha text check (char_length(campanha) <= 100),
    add column conteudo text check (char_length(conteudo) <= 100),
    add column referencia text check (char_length(referencia) <= 120);
