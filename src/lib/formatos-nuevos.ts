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

export type Caja = { x: number; y: number; w: number; h: number };

/** Diferencia de color (0-255) a partir de la cual un punto ya no es fondo. */
const UMBRAL_FONDO = 38;

const mediana = (xs: number[]) => {
  const o = [...xs].sort((a, b) => a - b);
  return o[Math.floor(o.length / 2)] ?? 0;
};

/**
 * Busca el borde de la cédula en una foto (puntos RGBA) tomada sobre un fondo parejo:
 * el color del fondo sale del marco exterior de la imagen y la cédula es la zona que se
 * distingue de él. Devuelve null cuando no hay un fondo parejo alrededor (la foto ya
 * viene ajustada a la cédula) o cuando lo encontrado es demasiado pequeño para ser la cédula.
 */
export function bordeCedula(px: ArrayLike<number>, w: number, h: number): Caja | null {
  if (w < 8 || h < 8 || px.length < w * h * 4) return null;
  const marco: number[] = [];
  for (let x = 0; x < w; x++) marco.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) marco.push(y * w, y * w + w - 1);
  const fondo = [0, 1, 2].map((c) => mediana(marco.map((i) => px[i * 4 + c] ?? 0)));
  const distinto = (i: number) =>
    Math.max(
      Math.abs((px[i * 4] ?? 0) - (fondo[0] ?? 0)),
      Math.abs((px[i * 4 + 1] ?? 0) - (fondo[1] ?? 0)),
      Math.abs((px[i * 4 + 2] ?? 0) - (fondo[2] ?? 0)),
    ) > UMBRAL_FONDO;
  if (marco.filter((i) => !distinto(i)).length < marco.length * 0.8) return null;

  const cols = new Array<number>(w).fill(0);
  const filas = new Array<number>(h).fill(0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (distinto(y * w + x)) {
        cols[x] = (cols[x] ?? 0) + 1;
        filas[y] = (filas[y] ?? 0) + 1;
      }
    }
  }
  // Una línea pertenece a la cédula si tiene suficientes puntos distintos al fondo (descarta motas sueltas).
  const limites = (xs: number[]): [number, number] | null => {
    const min = Math.max(2, Math.max(...xs) * 0.15);
    const a = xs.findIndex((v) => v >= min);
    if (a < 0) return null;
    let b = xs.length - 1;
    while (b > a && (xs[b] ?? 0) < min) b--;
    return [a, b];
  };
  const lx = limites(cols);
  const ly = limites(filas);
  if (!lx || !ly) return null;
  const caja = { x: lx[0], y: ly[0], w: lx[1] - lx[0] + 1, h: ly[1] - ly[0] + 1 };
  if (caja.w * caja.h < w * h * 0.12) return null;
  return caja;
}

/** Cuánto puede diferir la proporción encontrada de la real para considerarla la cédula completa. */
const TOLERANCIA_CEDULA = 0.15;

/**
 * Zona final de la foto (ya derecha) que se imprime en 8.5 × 5.5 cm. Si se encontró el
 * borde y su proporción es la de una cédula, se usa completa para que coincida con la
 * original; si no, se toma el centro con la proporción exacta.
 */
export function ajusteCedula(w: number, h: number, bordeEncontrado: boolean): { sx: number; sy: number; sw: number; sh: number } {
  const ratio = CEDULA_CM.ancho / CEDULA_CM.alto;
  if (bordeEncontrado && w > 0 && h > 0 && Math.abs(w / h / ratio - 1) <= TOLERANCIA_CEDULA) {
    return { sx: 0, sy: 0, sw: w, sh: h };
  }
  return recorteCedula(w, h);
}

/** Una cédula fotografiada de pie (más alta que ancha) se acuesta antes de recortarla. */
export const cedulaDePie = (w: number, h: number) => h > w * 1.1;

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
