-- Serrano OS · Entregas: arquivos anexados a uma tarefa (o que o time entrega).
--
-- O anexo é um documento comum (versões, download, histórico) ligado à tarefa. Apagar a tarefa
-- não apaga o arquivo: ele continua em Documentos, só perde o vínculo.

alter table gestao.documentos
    add column tarefa_id uuid references gestao.tarefas (id) on delete set null;
create index documentos_tarefa_idx on gestao.documentos (tarefa_id) where tarefa_id is not null;
