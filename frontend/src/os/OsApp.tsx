import { lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

import { Carregando } from "../componentes/ui";
import { ErroApi } from "../lib/api";
import { Entrar, SemAcesso } from "./Entrar";
import { LayoutOs } from "./LayoutOs";
import { MODULOS } from "./modulos";
import EmBreve from "./paginas/EmBreve";
import Inicio from "./paginas/Inicio";
import { useSessaoOs } from "./sessao";

const Configuracoes = lazy(() => import("./paginas/Configuracoes"));
const Clientes = lazy(() => import("./paginas/Clientes"));
const Comercial = lazy(() => import("./paginas/Comercial"));
const Tarefas = lazy(() => import("./paginas/Tarefas"));
const Projetos = lazy(() => import("./paginas/Projetos"));
const Processos = lazy(() => import("./paginas/Processos"));
const Atividades = lazy(() => import("./paginas/Atividades"));
const Agenda = lazy(() => import("./paginas/Agenda"));
const Reunioes = lazy(() => import("./paginas/Reunioes"));
const Financeiro = lazy(() => import("./paginas/Financeiro"));
const Documentos = lazy(() => import("./paginas/Documentos"));
const Assinaturas = lazy(() => import("./paginas/Assinaturas"));
const Campanhas = lazy(() => import("./paginas/Campanhas"));

export default function OsApp() {
  const { sessao, carregando, eu, erro, pode } = useSessaoOs();

  if (carregando) return <div className="grid min-h-screen place-items-center"><Carregando /></div>;
  if (!sessao) return <Entrar />;
  if (!eu) return <SemAcesso codigo={erro instanceof ErroApi ? erro.code : undefined} />;

  return (
    <Routes>
      <Route element={<LayoutOs />}>
        <Route index element={<Inicio />} />
        {pode("configuracoes") && <Route path="configuracoes/*" element={<Configuracoes />} />}
        {pode("clientes") && <Route path="clientes/*" element={<Clientes />} />}
        {pode("comercial") && <Route path="comercial" element={<Comercial />} />}
        {pode("comercial") && <Route path="campanhas" element={<Campanhas />} />}
        <Route path="tarefas" element={<Tarefas />} />
        {pode("projetos") && <Route path="projetos/*" element={<Projetos />} />}
        {pode("projetos") && <Route path="processos/*" element={<Processos />} />}
        <Route path="atividades" element={<Atividades />} />
        <Route path="agenda" element={<Agenda />} />
        <Route path="reunioes/*" element={<Reunioes />} />
        <Route path="financeiro" element={<Financeiro />} />
        <Route path="documentos/*" element={<Documentos />} />
        {pode("assinaturas") && <Route path="assinaturas" element={<Assinaturas />} />}
        {MODULOS.filter((m) => !m.pronto && pode(m.modulo)).map((m) => (
          <Route key={m.modulo} path={m.para.slice(1)} element={<EmBreve info={m} />} />
        ))}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
