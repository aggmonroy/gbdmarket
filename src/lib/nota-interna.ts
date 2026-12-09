/** Nota de comunicación interna: datos y formato del texto (sin acceso a datos ni a la pantalla). */
import { hoyISO } from "./formatos";

export const ALINEACIONES = ["left", "center", "right", "justify"] as const;
export type Alineacion = (typeof ALINEACIONES)[number];

export const ALINEACION_LABEL: Record<Alineacion, string> = {
  left: "Alinear a la izquierda",
  center: "Centrar",
  right: "Alinear a la derecha",
  justify: "Justificar",
};

/** Texto con las opciones de formato que se le pueden aplicar. */
export type TextoFormato = { texto: string; negrita: boolean; cursiva: boolean; subrayado: boolean; alineacion: Alineacion };

export const textoFormato = (p: Partial<TextoFormato> = {}): TextoFormato => ({
  texto: "",
  negrita: false,
  cursiva: false,
  subrayado: false,
  alineacion: "left",
  ...p,
});

/** Estilo con que se escribe e imprime el texto. */
export function estiloTexto(t: Pick<TextoFormato, "negrita" | "cursiva" | "subrayado" | "alineacion">) {
  return {
    fontWeight: t.negrita ? 700 : 400,
    fontStyle: t.cursiva ? "italic" : "normal",
    textDecoration: t.subrayado ? "underline" : "none",
    textAlign: ALINEACIONES.includes(t.alineacion) ? t.alineacion : "left",
  } as const;
}

export type NotaInterna = {
  fecha: string;
  destinatario: TextoFormato;
  asunto: string;
  cuerpo: TextoFormato;
  remitente: string;
  cargo: string;
  seccion: string;
  anexos: string;
};

export const notaInternaInicial = (): NotaInterna => ({
  fecha: hoyISO(),
  destinatario: textoFormato({ negrita: true }),
  asunto: "",
  cuerpo: textoFormato({ alineacion: "justify" }),
  remitente: "",
  cargo: "",
  seccion: "SECCIÓN LÍNEA BLANCA",
  anexos: "",
});
