/** Reglas de los formatos de cobros, ahorros, cheques y cuadre de NT (sin acceso a datos ni a la pantalla). */
import { hoyISO, redondear, sumarComprobantes } from "./formatos";

/** Formatos que se imprimen y descargan sin dejar documento en el registro diario. */
export const FORMATOS_SIN_REGISTRO: readonly string[] = ["autorizacion-direccion"];

// ---------------------------------------------------------------- Notas de morosidad

export type TipoNotaMorosa = "no-vencida" | "vencida";

export const NOTA_MOROSA: Record<TipoNotaMorosa, { opcion: string; titulo: string; asunto: string }> = {
  "no-vencida": {
    opcion: "No vencida",
    titulo: "MOROSIDAD NO VENCIDA",
    asunto: "Aviso de cuenta próxima a vencer – posible retiro de artículos",
  },
  vencida: {
    opcion: "Vencida",
    titulo: "MOROSIDAD VENCIDA",
    asunto: "Notificación de deuda vencida y requerimiento de pago inmediato",
  },
};

export type NotaMorosa = {
  tipo: TipoNotaMorosa;
  numero: string;
  fecha: string;
  nombre: string;
  cliente: string;
  productos: string[];
  mora: string;
  factura: string;
  vence: string;
  sinAbonosDesde: string;
  contratoFecha: string;
  firmante: string;
  cargo: string;
};

export const notaMorosaInicial = (): NotaMorosa => ({
  tipo: "no-vencida",
  numero: "",
  fecha: hoyISO(),
  nombre: "",
  cliente: "",
  productos: [""],
  mora: "",
  factura: "",
  vence: "",
  sinAbonosDesde: "",
  contratoFecha: "",
  firmante: "",
  cargo: "",
});

/** Código de la nota: LB-NC-(número de nota)-(día-mes)-(año). Ej.: LB-NC-15-09-12-2026. */
export function codigoNotaCobro(numero: string, fecha: string): string {
  const [y, m, d] = fecha.split("-");
  const n = numero.trim() || "___";
  return y && m && d ? `LB-NC-${n}-${d}-${m}-${y}` : `LB-NC-${n}`;
}

// ---------------------------------------------------------------- Foto de la cédula

/** Tamaño en que se imprime la foto de la cédula (cm). */
export const CEDULA_CM = { ancho: 8.5, alto: 5.5 } as const;

/** Zona centrada de la foto que conserva la proporción 8.5 × 5.5 de la cédula impresa. */
export function recorteCedula(w: number, h: number): { sx: number; sy: number; sw: number; sh: number } {
  const ratio = CEDULA_CM.ancho / CEDULA_CM.alto;
  if (w <= 0 || h <= 0) return { sx: 0, sy: 0, sw: 0, sh: 0 };
  if (w / h > ratio) {
    const sw = Math.round(h * ratio);
    return { sx: Math.round((w - sw) / 2), sy: 0, sw, sh: h };
  }
  const sh = Math.round(w / ratio);
  return { sx: 0, sy: Math.round((h - sh) / 2), sw: w, sh };
}

// ---------------------------------------------------------------- Cuadre de NT (FORMATO.xlsx)

export const FILAS_VENTAS_NT = 40;
export const FILAS_ASIENTO_NT = 21;

/** Cuentas fijas del asiento PRE-NT y de la corrección. */
export const CUENTAS_NT: readonly { codigo: string; nombre: string }[] = [
  { codigo: "11-01-300-01-06", nombre: "B.N.P LINEA BLANCA" },
  { codigo: "11-06-207-04-00", nombre: "CXC" },
  { codigo: "11-07-100-04-00", nombre: "INVENTARIO MERC" },
  { codigo: "11-07-100-05-00", nombre: "INVENTARIO BORDADOS" },
  { codigo: "21-01-608-04-00", nombre: "ITBMS" },
  { codigo: "41-11-100-04-00", nombre: "VENTAS" },
  { codigo: "41-11-100-11-00", nombre: "VENTAS BORDADOS" },
  { codigo: "41-11-200-04-00", nombre: "DEVOLUCIÓN BORDADOS" },
  { codigo: "50-01-100-04-00", nombre: "COMPRAS" },
  { codigo: "50-01-100-07-00", nombre: "COMPRAS BORDADOS" },
  { codigo: "41-99-101-04-00", nombre: "INGRESOS VARIOS" },
];

export type FilaVentaNT = { ventaBordados: string; ventaLinea: string; costoBordados: string; costoLinea: string };
export type FilaAsientoNT = { codigo: string; nombre: string; debito: string; credito: string };
export type CuadreNT = { fecha: string; ventas: FilaVentaNT[]; preNt: FilaAsientoNT[]; correccion: FilaAsientoNT[] };

const asientoInicial = (): FilaAsientoNT[] =>
  Array.from({ length: FILAS_ASIENTO_NT }, (_, i) => ({
    codigo: CUENTAS_NT[i]?.codigo ?? "",
    nombre: CUENTAS_NT[i]?.nombre ?? "",
    debito: "",
    credito: "",
  }));

/** Hoja en blanco: todos los montos valen 0 hasta que se escriben. */
export const cuadreNtInicial = (): CuadreNT => ({
  fecha: hoyISO(),
  ventas: Array.from({ length: FILAS_VENTAS_NT }, () => ({ ventaBordados: "", ventaLinea: "", costoBordados: "", costoLinea: "" })),
  preNt: asientoInicial(),
  correccion: asientoInicial(),
});

const total = (xs: string[]) => redondear(xs.reduce((a, v) => a + sumarComprobantes(v), 0));

/** Totales del Excel: suma por columna, ventas y costos combinados, y débitos y créditos de cada asiento. */
export function calcularCuadreNT(c: Pick<CuadreNT, "ventas" | "preNt" | "correccion">) {
  const ventaBordados = total(c.ventas.map((f) => f.ventaBordados));
  const ventaLinea = total(c.ventas.map((f) => f.ventaLinea));
  const costoBordados = total(c.ventas.map((f) => f.costoBordados));
  const costoLinea = total(c.ventas.map((f) => f.costoLinea));
  const asiento = (fs: FilaAsientoNT[]) => ({ debito: total(fs.map((f) => f.debito)), credito: total(fs.map((f) => f.credito)) });
  return {
    ventaBordados,
    ventaLinea,
    costoBordados,
    costoLinea,
    totalVentas: redondear(ventaBordados + ventaLinea),
    totalCostos: redondear(costoBordados + costoLinea),
    preNt: asiento(c.preNt),
    correccion: asiento(c.correccion),
  };
}
