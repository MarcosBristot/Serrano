-- Serrano OS · "hoje" no fuso do time. O servidor roda em UTC: depois das 21h de Brasília,
-- current_date já é o dia seguinte e as tarefas do dia apareciam como atrasadas.

create or replace function gestao.hoje() returns date
    language sql stable parallel safe
    set search_path = ''
    as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

grant execute on function gestao.hoje() to campero_backend, service_role;
