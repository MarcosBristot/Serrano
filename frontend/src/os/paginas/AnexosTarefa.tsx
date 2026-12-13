/** Arquivos da tarefa: o que o time anexa e a entrega (que manda a tarefa para revisão). */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Paperclip, Send, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";

import { Erro } from "../../componentes/ui";
import { abrirArquivo, api, baixar, enviarFormulario } from "../../lib/api";
import { tamanho, type Documento } from "../documentos";
import { useSessaoOs } from "../sessao";

const ABRE_NO_NAVEGADOR = /\.(pdf|png|jpe?g|gif|webp|txt)$/i;

export function AnexosTarefa({ tarefaId, editar, podeEntregar }: { tarefaId: string; editar: boolean; podeEntregar: boolean }) {
  const qc = useQueryClient();
  const { pode } = useSessaoOs();
  const chave = ["os", "tarefa", tarefaId, "anexos"];
  const anexos = useQuery({ queryKey: chave, queryFn: () => api<Documento[]>(`/os/tarefas/${tarefaId}/anexos`) });
  const entrada = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [nota, setNota] = useState("");
  const [progresso, setProgresso] = useState<number | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [erroArquivo, setErroArquivo] = useState<unknown>(null);

  const enviar = useMutation({
    mutationFn: (entregar: boolean) => {
      const form = new FormData();
      form.append("arquivo", arquivo!);
      form.append("entregar", String(entregar));
      if (nota.trim()) form.append("nota", nota.trim());
      return enviarFormulario<Documento>(`/os/tarefas/${tarefaId}/anexos`, form, setProgresso);
    },
    onSuccess: () => {
      setArquivo(null);
      setNota("");
      qc.invalidateQueries({ queryKey: ["os"] });
    },
    onSettled: () => setProgresso(null),
  });

  const escolher = (f: File | undefined | null) => {
    if (!f) return;
    enviar.reset();
    setArquivo(f);
  };
  const abrir = (d: Documento) => {
    const nome = d.nome_arquivo ?? d.titulo;
    const acao = ABRE_NO_NAVEGADOR.test(nome)
      ? abrirArquivo(`/os/documentos/${d.id}/arquivo`, { inline: true }, nome)
      : baixar(`/os/documentos/${d.id}/arquivo`, {}, nome);
    acao.catch(setErroArquivo);
  };
  const itens = anexos.data ?? [];

  return (
    <div>
      <span className="rotulo">Arquivos {itens.length > 0 && <span className="font-normal normal-case text-folha-900/50">· {itens.length}</span>}</span>
      {itens.length > 0 && (
        <ul className="mb-2 divide-y divide-white/5 rounded-xl border border-white/10">
          {itens.map((d) => (
            <li key={d.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <FileText size={16} className="shrink-0 text-folha-900/50" />
              <button className="min-w-0 flex-1 text-left" onClick={() => abrir(d)} title="Abrir">
                <div className="truncate font-semibold hover:underline">{d.nome_arquivo ?? d.titulo}</div>
                <div className="truncate text-xs text-folha-900/50">
                  {[tamanho(d.tamanho), d.criado_por_nome, new Date(d.criado_em).toLocaleDateString("pt-BR")].filter(Boolean).join(" · ")}
                  {d.descricao && ` · ${d.descricao}`}
                </div>
              </button>
              <button className="text-folha-900/50 hover:text-folha-950" aria-label="Baixar"
                onClick={() => baixar(`/os/documentos/${d.id}/arquivo`, {}, d.nome_arquivo ?? d.titulo).catch(setErroArquivo)}>
                <Download size={15} />
              </button>
              {pode("documentos") && <Link to={`/documentos/${d.id}`} className="text-xs text-folha-900/50 hover:text-folha-950">versões</Link>}
            </li>
          ))}
        </ul>
      )}
      {!!erroArquivo && <Erro erro={erroArquivo} />}

      {editar && !arquivo && (
        <div
          onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
          onDragLeave={() => setArrastando(false)}
          onDrop={(e) => { e.preventDefault(); setArrastando(false); escolher(e.dataTransfer.files[0]); }}
          className={`flex flex-wrap items-center gap-2 rounded-xl border border-dashed px-3 py-3 text-sm ${arrastando ? "border-broto-400 bg-broto-500/10" : "border-white/15"}`}
        >
          <Paperclip size={16} className="text-folha-900/50" />
          <span className="flex-1 text-folha-900/60">{itens.length ? "Anexar outro arquivo" : "Arraste o arquivo aqui ou"}</span>
          <button type="button" className="btn-secundario !py-1.5" onClick={() => entrada.current?.click()}><Upload size={14} /> Escolher arquivo</button>
          <input ref={entrada} type="file" className="hidden" onChange={(e) => { escolher(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      )}

      {editar && arquivo && (
        <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-center gap-2 text-sm">
            <FileText size={16} className="shrink-0 text-folha-900/50" />
            <span className="min-w-0 flex-1 truncate font-semibold">{arquivo.name}</span>
            <span className="text-xs text-folha-900/50">{tamanho(arquivo.size)}</span>
            <button aria-label="Trocar arquivo" className="text-folha-900/50 hover:text-folha-950" disabled={enviar.isPending} onClick={() => setArquivo(null)}><X size={15} /></button>
          </div>
          <input className="campo !py-1.5 text-sm" maxLength={500} placeholder="Recado para quem pediu (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} />
          {progresso !== null && (
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-broto-500 transition-all" style={{ width: `${Math.round(progresso * 100)}%` }} /></div>
          )}
          {enviar.error && <Erro erro={enviar.error} />}
          <div className="flex flex-wrap justify-end gap-2">
            <button className="btn-secundario !py-1.5" disabled={enviar.isPending} onClick={() => enviar.mutate(false)}><Paperclip size={14} /> Só anexar</button>
            {podeEntregar && (
              <button className="btn-primario !py-1.5" disabled={enviar.isPending} onClick={() => enviar.mutate(true)}><Send size={14} /> Entregar para revisão</button>
            )}
          </div>
          {podeEntregar && <p className="text-xs text-folha-900/50">“Entregar” manda a tarefa para revisão e avisa quem pediu.</p>}
        </div>
      )}
    </div>
  );
}
