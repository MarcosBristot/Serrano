import { Cabecalho, Vazio } from "../../componentes/ui";
import type { InfoModulo } from "../modulos";

export default function EmBreve({ info }: { info: InfoModulo }) {
  return (
    <>
      <Cabecalho titulo={info.rotulo} sub={info.descricao} />
      <Vazio
        titulo={`Chega na fase ${info.fase}`}
        texto="Este módulo está no plano de evolução do Bolicho Serrano e entra numa das próximas entregas."
      />
    </>
  );
}
