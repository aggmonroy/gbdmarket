/** Reglas del registro de notas enviadas (secuencia, destinatario y acuse de recibo). */
import { z } from "zod";

/** Formatos que son notas: comparten una sola numeración y un solo registro. */
export const NOTAS: Record<string, { nombre: string }> = {
  "nota-morosa": { nombre: "Nota de morosidad" },
  "pignorar-ahorros": { nombre: "Pignorar ahorros" },
  "transferencia-ahorros": { nombre: "Transferencia de ahorros a CXC" },
  "nota-interna": { nombre: "Comunicación interna" },
};

export const esNota = (formato: string) => Object.hasOwn(NOTAS, formato);

/** Primer número de la secuencia cuando todavía no hay notas. */
export const NOTA_INICIAL = 1;

/** Las notas se numeran desde enero de 2027; las anteriores se guardan solo con su fecha. */
export const NOTAS_NUMERADAS_DESDE = "2027-01-01";

/** ¿Una nota emitida en esta fecha (hora de Panamá) recibe número de secuencia? */
export const numeraNota = (fechaEmision: string) => fechaEmision >= NOTAS_NUMERADAS_DESDE;

/** La secuencia es automática: siempre el número siguiente al último usado. */
export const siguienteNumeroNota = (ultimo: number | null | undefined) =>
  Math.max(NOTA_INICIAL, Math.floor(Number(ultimo) || 0) + 1);

const COOPERATIVA = "Cooperativa Gladys B. de Ducasa, R.L.";

/**
 * A quién va dirigida la nota: la de morosidad, al cliente; las de ahorros
 * van dirigidas a la Cooperativa y se anota el asociado que la firma; la comunicación
 * interna, a quien se escribió como destinatario (sus dos primeras líneas).
 */
export function destinatarioNota(formato: string, borrador: unknown): string {
  if (formato === "nota-interna") {
    const d = (borrador as { destinatario?: { texto?: unknown } } | null)?.destinatario?.texto;
    return String(d ?? "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 2).join(", ").slice(0, 200);
  }
  const nombre = String((borrador as { nombre?: unknown } | null)?.nombre ?? "").trim();
  if (formato === "nota-morosa") return nombre.slice(0, 160);
  return `${COOPERATIVA}${nombre ? ` (asociado: ${nombre})` : ""}`.slice(0, 200);
}

/**
 * Código de la nota: LB-NC-(número)-(día-mes)-(año) para morosidad y "Nota N.º" en las demás.
 * Una nota sin número (antes de que empiece la secuencia) lleva solo la fecha.
 */
export function codigoNota(formato: string, numero: number | string | null | undefined, fecha: string): string {
  const n = numero ? String(numero).trim() : "";
  if (formato !== "nota-morosa") return n ? `Nota N.º ${n}` : "Sin número";
  const [y, m, d] = fecha.split("-");
  return ["LB-NC", n, ...(y && m && d ? [d, m, y] : [])].filter(Boolean).join("-");
}

/** Rango por defecto del registro: del primer día del mes a hoy. */
export const inicioDeMes = (hoy: string) => `${hoy.slice(0, 8)}01`;

/** Si las fechas vienen al revés, se ordenan para que el rango siempre sea válido. */
export const ordenarRango = (desde: string, hasta: string): [string, string] => (hasta < desde ? [hasta, desde] : [desde, hasta]);

const token = z.string().min(1);
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const fechaOpcional = z.union([fecha, z.literal("")]);

export const listarNotasSchema = z.object({ token, desde: fecha, hasta: fecha });

export const actualizarNotaSchema = z.object({
  token,
  id: z.string().uuid(),
  fecha_entrega: fechaOpcional,
  recibido_por: z.string().trim().max(120),
  fecha_recibo: fechaOpcional,
});

export type NotaFila = {
  id: string;
  numero: string;
  formato: string;
  fecha: string;
  fecha_nota: string;
  estado: "vigente" | "anulado" | "eliminado";
  nota_numero: number | null;
  destinatario: string;
  fecha_entrega: string;
  confeccionada_por: string;
  recibido_por: string;
  fecha_recibo: string;
};
