-- Bolicho: excluir comentários e registros manuais da linha do tempo.
-- A linha continua no lugar (para não sumir da conversa), mas o texto é apagado:
-- fica só "comentário excluído por X". Registros automáticos (mudanca, sistema) não são excluídos.
alter table gestao.historico
    add column excluido_em  timestamptz,
    add column excluido_por uuid references gestao.colaboradores (id) on delete set null;

alter table gestao.historico drop constraint historico_texto_check;
alter table gestao.historico add constraint historico_texto_check check (
    char_length(texto) <= 5000 and (char_length(texto) >= 1 or excluido_em is not null)
);

-- O backend só pode mexer nestas colunas: o resto da linha do tempo continua só acrescentando.
grant update (texto, dados, excluido_em, excluido_por) on gestao.historico to campero_backend;
