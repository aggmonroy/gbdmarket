/**
 * Pedido que llega desde la lista de precios de proveedores (página externa) por el enlace
 *   /portal#pedido=<encodeURIComponent(JSON)>
 * Es entrada externa: se valida, se guarda como pendiente (por si primero hay que iniciar
 * sesión) y se limpia de la dirección. El formato «Pedido a proveedor» lo consume una vez.
 */
import { z } from "zod";

export const MAX_LINEAS_PEDIDO = 100;
const CLAVE = "gbd_pedido_pendiente";
/** Un pendiente viejo no debe abrir el pedido días después. */
const VIGENCIA_MS = 24 * 60 * 60 * 1000;
const MAX_HASH = 200_000;

// eslint-disable-next-line no-control-regex
const texto = (max: number) => z.string().transform((s) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim()).pipe(z.string().max(max));

const lineaSchema = z
  .object({
    modelo: texto(60).default(""),
    descripcion: texto(300).default(""),
    precio: z.number().finite().nonnegative().max(1_000_000).default(0),
    proveedor: texto(80).optional(),
    cantidad: z.number().finite().positive().max(100_000).default(1),
  })
  .refine((l) => l.modelo !== "" || l.descripcion !== "", "Artículo sin modelo ni descripción");

const pedidoSchema = z.array(lineaSchema).min(1).max(MAX_LINEAS_PEDIDO);

export type ArticuloPedido = { modelo: string; descripcion: string; precio: number; cantidad: number; proveedor?: string };

/** Valida un pedido externo ya convertido de JSON. Devuelve null si no cumple las reglas. */
export function validarPedidoExterno(dato: unknown): ArticuloPedido[] | null {
  const r = pedidoSchema.safeParse(dato);
  if (!r.success) return null;
  return r.data.map((l) => ({
    modelo: l.modelo,
    descripcion: l.descripcion,
    precio: Math.round(l.precio * 100) / 100,
    cantidad: l.cantidad,
    ...(l.proveedor ? { proveedor: l.proveedor } : {}),
  }));
}

/**
 * Lee `#pedido=...` de la dirección.
 * - `null`: la dirección no trae pedido.
 * - `"invalido"`: lo trae pero no pasa la validación.
 */
export function leerPedidoDeHash(hash: string): ArticuloPedido[] | "invalido" | null {
  const h = hash.replace(/^#/, "");
  const par = h.split("&").find((x) => x.startsWith("pedido="));
  if (par === undefined) return null;
  if (h.length > MAX_HASH) return "invalido";
  try {
    return validarPedidoExterno(JSON.parse(decodeURIComponent(par.slice("pedido=".length)))) ?? "invalido";
  } catch {
    return "invalido";
  }
}

/** Al cargar: si la dirección trae un pedido, lo guarda como pendiente y limpia la dirección. */
export function capturarPedidoDeHash(): "guardado" | "invalido" | null {
  const r = leerPedidoDeHash(window.location.hash);
  if (r === null) return null;
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  if (r === "invalido") return "invalido";
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ t: Date.now(), articulos: r }));
  } catch {
    return "invalido";
  }
  return "guardado";
}

/** Pedido pendiente vigente (se vuelve a validar: lo guardado tampoco es de confianza). */
export function leerPedidoPendiente(ahora = Date.now()): ArticuloPedido[] | null {
  try {
    const raw = localStorage.getItem(CLAVE);
    if (!raw) return null;
    const j = JSON.parse(raw) as { t?: unknown; articulos?: unknown };
    const arts = typeof j.t === "number" && ahora - j.t < VIGENCIA_MS ? validarPedidoExterno(j.articulos) : null;
    if (!arts) localStorage.removeItem(CLAVE);
    return arts;
  } catch {
    borrarPedidoPendiente();
    return null;
  }
}

export function borrarPedidoPendiente() {
  try {
    localStorage.removeItem(CLAVE);
  } catch {
    /* sin almacenamiento */
  }
}
