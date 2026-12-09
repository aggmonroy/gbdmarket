import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Mail } from "lucide-react";
import { partesFecha } from "@/lib/formatos";
import { hoyPanama } from "@/lib/formatos-registro";
import {
  ALINEACIONES,
  ALINEACION_LABEL,
  estiloTexto,
  notaInternaInicial,
  textoFormato,
  type Alineacion,
  type NotaInterna,
  type TextoFormato,
} from "@/lib/nota-interna";
import { numeraNota } from "@/lib/notas-registro";
import { AnexosDe, Celda, EditorFormato, EnLinea, MembreteNota, nombreArchivo, useBorrador } from "./hoja";
import { useEmitir } from "./registro-ctx";

const CLAVE = "gbd_formato_nota_interna";
const ICONO_ALINEACION: Record<Alineacion, typeof AlignLeft> = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify };

function fechaCarta(fecha: string): string {
  const f = partesFecha(fecha);
  return f.dia ? `${f.dia} de ${f.mes} de ${f.anio}` : "";
}

/** Texto de varias líneas con negrita, cursiva, subrayado y alineación. */
function TextoConFormato({
  nombre,
  valor,
  onChange,
  filas,
  placeholder,
}: {
  nombre: string;
  valor: TextoFormato;
  onChange: (v: TextoFormato) => void;
  filas: number;
  placeholder: string;
}) {
  const estilo = estiloTexto(valor);
  const alternar = (k: "negrita" | "cursiva" | "subrayado") => onChange({ ...valor, [k]: !valor[k] });
  // Crece con el texto en los navegadores que no ajustan la altura solos.
  const lineas = valor.texto.split("\n").reduce((n, l) => n + 1 + Math.floor(l.length / 95), 0);
  return (
    <div className="fmt-texto">
      <div className="fmt-noprint fmt-texto__barra" role="toolbar" aria-label={`Formato del ${nombre}`}>
        <button type="button" aria-pressed={valor.negrita} aria-label={`Negrita en ${nombre}`} onClick={() => alternar("negrita")}>
          <b>N</b>
        </button>
        <button type="button" aria-pressed={valor.cursiva} aria-label={`Cursiva en ${nombre}`} onClick={() => alternar("cursiva")}>
          <i>K</i>
        </button>
        <button type="button" aria-pressed={valor.subrayado} aria-label={`Subrayado en ${nombre}`} onClick={() => alternar("subrayado")}>
          <u>S</u>
        </button>
        {ALINEACIONES.map((a) => {
          const Icono = ICONO_ALINEACION[a];
          return (
            <button
              key={a}
              type="button"
              aria-pressed={valor.alineacion === a}
              aria-label={`${ALINEACION_LABEL[a]} el ${nombre}`}
              onClick={() => onChange({ ...valor, alineacion: a })}
            >
              <Icono size={14} />
            </button>
          );
        })}
      </div>
      <textarea
        className="fmt-in"
        aria-label={nombre[0]?.toUpperCase() + nombre.slice(1)}
        rows={Math.max(filas, lineas)}
        style={estilo}
        value={valor.texto}
        placeholder={placeholder}
        onChange={(e) => onChange({ ...valor, texto: e.target.value })}
      />
      <div className="fmt-out fmt-out--block" style={estilo}>
        {valor.texto}
      </div>
    </div>
  );
}

/** Nota de comunicación interna con el membrete de las notas de morosidad. */
export function NotaInternaEditor({ onVolver }: { onVolver: () => void }) {
  const [n, setN, reiniciar] = useBorrador<NotaInterna>(CLAVE, notaInternaInicial);
  const set = (k: "fecha" | "asunto" | "remitente" | "cargo" | "seccion" | "anexos") => (v: string) => setN((x) => ({ ...x, [k]: v }));
  const { doc } = useEmitir();
  const destinatario = n.destinatario ?? textoFormato();
  const cuerpo = n.cuerpo ?? textoFormato();
  const primeraLinea = destinatario.texto.split("\n")[0]?.trim() ?? "";

  return (
    <EditorFormato
      titulo="Nota de comunicación interna"
      icono={Mail}
      orientacion="portrait"
      archivo={nombreArchivo(`nota-interna-${primeraLinea || "destinatario"}`, n.fecha)}
      ayuda="Escribe el destinatario, el asunto, el cuerpo y quién la envía. El destinatario y el cuerpo tienen botones de negrita, cursiva, subrayado y alineación. Las imágenes anexas se imprimen en hojas aparte."
      onVolver={onVolver}
      onReiniciar={reiniciar}
    >
      <MembreteNota />
      <div className="fmt-escrito">
        {doc?.nota ? (
          <p className="fmt-escrito__codigo">Nota N.º {doc.nota}</p>
        ) : (
          numeraNota(hoyPanama()) && <p className="fmt-noprint fmt-escrito__nota-auto">El número de nota se asigna al imprimir o descargar.</p>
        )}
        <p>
          Las Tablas, <EnLinea ancho={210} type="date" value={n.fecha} onChange={set("fecha")} label="Fecha" mostrar={fechaCarta(n.fecha)} />
        </p>
        <TextoConFormato
          nombre="destinatario"
          valor={destinatario}
          onChange={(v) => setN((x) => ({ ...x, destinatario: v }))}
          filas={3}
          placeholder={"Destinatario: nombre\ncargo o sección\nE. S. D."}
        />
        <div className="fmt-interna__asunto">
          <span>Asunto:</span>
          <span>
            <Celda value={n.asunto} onChange={set("asunto")} label="Asunto" placeholder="Asunto de la nota" bold />
          </span>
        </div>
        <TextoConFormato
          nombre="cuerpo de la nota"
          valor={cuerpo}
          onChange={(v) => setN((x) => ({ ...x, cuerpo: v }))}
          filas={10}
          placeholder="Cuerpo de la nota"
        />
        <div className="fmt-escrito__firma">
          <div>Atentamente,</div>
          <div className="fmt-firma-carta__raya" />
          <div>
            <Celda value={n.remitente} onChange={set("remitente")} label="Remitente" placeholder="Remitente" bold />
          </div>
          <div>
            <Celda value={n.cargo} onChange={set("cargo")} label="Cargo" placeholder="Cargo" />
          </div>
          <div>
            <Celda value={n.seccion} onChange={set("seccion")} label="Sección" placeholder="Sección" />
          </div>
        </div>
        <div className={n.anexos?.trim() ? "fmt-interna__asunto" : "fmt-interna__asunto fmt-noprint"}>
          <span>Anexos:</span>
          <span>
            <Celda value={n.anexos ?? ""} onChange={set("anexos")} label="Anexos" placeholder="Lista de anexos (opcional)" />
          </span>
        </div>
      </div>
      <AnexosDe clave={CLAVE} />
    </EditorFormato>
  );
}
