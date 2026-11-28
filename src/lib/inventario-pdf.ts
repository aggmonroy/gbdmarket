/**
 * Lectura del «Listado de Valorización» (inventario consolidado del sistema) y del
 * «Reporte de Ventas» diario, a partir de los textos posicionados que da pdfjs.
 */
export type ItemPdf = { x: number; y: number; s: string; page: number };
export type ExistenciaSistema = { sucursal: string; bodega: string; codigo: string; articulo: string; cantidad: number };
export type LineaVenta = { factura: string; cajero?: string; sucursal: string; bodega: string; codigo: string; articulo: string; cantidad: number };

const numPdf = (s: string) => {
  const t = s.trim();
  // 1.234,56 (inventario) o 1,234.56 (ventas)
  const n = /,\d{1,4}$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  const v = Number(n);
  return Number.isFinite(v) ? v : NaN;
};
const titulo = (s: string) => s.toLowerCase().replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase()).trim();

/** Agrupa los textos en filas (misma página, diferencia vertical ≤ 2). */
function filas(items: ItemPdf[]): ItemPdf[][] {
  const orden = [...items].filter((i) => i.s.trim()).sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  const out: ItemPdf[][] = [];
  for (const it of orden) {
    const f = out[out.length - 1];
    if (f && f[0].page === it.page && Math.abs(f[0].y - it.y) <= 2) f.push(it);
    else out.push([it]);
  }
  return out.map((f) => f.sort((a, b) => a.x - b.x));
}
const unir = (a: string, b: string) => (a.endsWith("-") ? a + b : `${a} ${b}`).trim();

/** Inventario por bodega. Bodega «PRINCIPAL» toma el nombre de la sucursal. */
export function leerInventarioSistema(items: ItemPdf[]): ExistenciaSistema[] {
  const out: ExistenciaSistema[] = [];
  let suc = "";
  let bod = "";
  let sucursal = "";
  let ultimo: ExistenciaSistema | null = null;
  let ultimoPage = -1;
  for (const f of filas(items)) {
    const txt = f.map((i) => i.s.trim());
    if (txt[0] === "Suc" || txt[0] === "Bod") {
      const nombre = txt.slice(2).join(" ");
      if (txt[0] === "Suc") suc = nombre;
      else {
        bod = txt[1] ?? "";
        sucursal = titulo(/principal/i.test(nombre) || !nombre ? suc : nombre);
      }
      ultimo = null;
      continue;
    }
    const cod = f.filter((i) => i.x < 75).map((i) => i.s.trim()).join(" ");
    const desc = f.find((i) => i.x >= 75 && i.x < 300);
    const cant = f.find((i) => i.x >= 400 && i.x < 475 && /^-?[\d.,]+$/.test(i.s.trim()));
    if (desc && cant && sucursal) {
      ultimo = { sucursal, bodega: bod, codigo: cod, articulo: desc.s.trim(), cantidad: numPdf(cant.s) || 0 };
      ultimoPage = f[0].page;
      out.push(ultimo);
    } else if (ultimo && cod && f.every((i) => i.x < 75) && f[0].page === ultimoPage) {
      ultimo.codigo = unir(ultimo.codigo, cod);
    } else if (!desc) {
      if (txt.some((t) => /Total|Clasificacion|Articulo/i.test(t))) ultimo = null;
    }
  }
  return out;
}

/** Líneas vendidas por factura. Las facturas anuladas no cuentan y las notas de crédito restan. */
export function leerReporteVentas(items: ItemPdf[], bodegas: Record<string, string> = {}): LineaVenta[] {
  const out: LineaVenta[] = [];
  let factura = "";
  let sucCod = "";
  let signo = 1;
  let anulada = false;
  let enCabecera = false;
  let enVendedor = false;
  let ultimo: LineaVenta | null = null;
  let cajero = "";
  for (const f of filas(items)) {
    const txt = f.map((i) => i.s.trim());
    const ic = txt.indexOf("CAJERO:");
    if (ic >= 0) { cajero = (txt[ic + 1] ?? "").toUpperCase(); continue; }
    if (txt.length === 1 && /^LB[A-Z]+$/i.test(txt[0])) { cajero = txt[0].toUpperCase(); continue; }
    if (txt[0] === "FACTURA") { enCabecera = true; ultimo = null; continue; }
    if (txt[0] === "VENDEDOR") { enVendedor = true; continue; }
    if (enCabecera) {
      factura = txt[0] ?? "";
      sucCod = f.find((i) => i.x >= 515)?.s.trim() ?? "";
      enCabecera = false;
      continue;
    }
    if (enVendedor) {
      const tipo = f.find((i) => i.x >= 285 && i.x < 360)?.s ?? "";
      signo = /cr[eé]dito|ncr|devol/i.test(tipo) ? -1 : 1;
      const an = f.find((i) => i.x >= 515)?.s.trim() ?? "";
      anulada = /^(s|si|sí|x|\*)$/i.test(an);
      enVendedor = false;
      continue;
    }
    const bod = f.find((i) => i.x >= 30 && i.x < 52 && /^\d{1,3}$/.test(i.s.trim()));
    const cant = f.find((i) => i.x >= 360 && i.x < 430 && /^-?[\d.,]+$/.test(i.s.trim()));
    const cod = f.filter((i) => i.x >= 105 && i.x < 185).map((i) => i.s.trim()).join(" ");
    const desc = f.filter((i) => i.x >= 185 && i.x < 360).map((i) => i.s.trim()).join(" ");
    if (bod && cant) {
      ultimo = null;
      if (anulada) continue;
      const b = bod.s.trim();
      ultimo = {
        factura,
        cajero,
        bodega: b,
        sucursal: SUCURSAL_CAJERO[cajero] ?? bodegas[b] ?? bodegas[sucCod] ?? `Bodega ${b}`,
        codigo: cod,
        articulo: desc,
        cantidad: signo * (numPdf(cant.s) || 0),
      };
      out.push(ultimo);
    } else if (ultimo && (cod || desc) && f.every((i) => i.x >= 105 && i.x < 360)) {
      if (cod) ultimo.codigo = unir(ultimo.codigo, cod);
      if (desc) ultimo.articulo = unir(ultimo.articulo, desc);
    } else ultimo = null;
  }
  return out.filter((l) => l.cantidad && !/^INGRESOS VARIOS/i.test(l.codigo));
}

/** Sucursal que se asume según quién facturó; se puede cambiar por factura antes de guardar. */
export const SUCURSAL_CAJERO: Record<string, string> = {
  LBAGOMEZ: "Las Tablas",
  LBMDIAZ: "Las Tablas",
  LBSTAYLOR: "Las Tablas",
  LBVJIMENEZ: "Tonosí",
};

/** Código de bodega → nombre de sucursal según el inventario. */
export function mapaBodegas(inv: ExistenciaSistema[]): Record<string, string> {
  const m: Record<string, string> = {};
  for (const e of inv) if (e.bodega && !m[e.bodega]) m[e.bodega] = e.sucursal;
  return m;
}

/** Extrae los textos posicionados de un PDF en el navegador. */
export async function itemsDePdf(file: File): Promise<ItemPdf[]> {
  const pdfjs: any = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const out: ItemPdf[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const c = await (await doc.getPage(p)).getTextContent();
    for (const it of c.items as any[])
      if (typeof it.str === "string" && it.str.trim())
        out.push({ x: Math.round(it.transform[4]), y: Math.round(it.transform[5]), s: it.str, page: p });
  }
  return out;
}

// ---------------------------------------------------------------- Consolidado
export type FilaInventario = {
  articulo: string;
  codigo: string;
  sistema: number;
  entradas: number;
  salidas: number;
  vendido: number;
  disponible: number;
};
type Mov = { origen: string; destino: string; lineas: { articulo: string; codigo: string; cantidad: string }[] };

const normTxt = (s: string) => s.toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");
const normSuc = (s: string) => {
  const t = s.trim().replace(/\s+/g, " ");
  return t ? titulo(t) : "";
};

/**
 * Inventario por sucursal = existencia del sistema + recibido − enviado − vendido.
 * Un artículo se reconoce por su descripción o por su código (los PDF recortan ambos).
 */
export function inventarioCompleto(
  base: ExistenciaSistema[],
  movs: Mov[],
  ventas: LineaVenta[],
): Record<string, FilaInventario[]> {
  const mapa = new Map<string, FilaInventario[]>();
  const buscar = (suc: string, codigo: string, articulo: string) => {
    const s = normSuc(suc);
    if (!s) return null;
    const lista = mapa.get(s) ?? [];
    mapa.set(s, lista);
    const c = normTxt(codigo);
    const a = normTxt(articulo);
    let f =
      (a && lista.find((x) => normTxt(x.articulo) === a)) ||
      (c && lista.find((x) => normTxt(x.codigo) === c)) ||
      (a.length >= 12 && lista.find((x) => { const y = normTxt(x.articulo); return y.length >= 12 && (y.startsWith(a) || a.startsWith(y)); })) ||
      (c.length >= 6 && lista.find((x) => { const y = normTxt(x.codigo); return y.length >= 6 && (y.startsWith(c) || c.startsWith(y)); })) ||
      null;
    if (!f) {
      f = { articulo: articulo.trim(), codigo: codigo.trim(), sistema: 0, entradas: 0, salidas: 0, vendido: 0, disponible: 0 };
      lista.push(f);
    }
    return f;
  };
  for (const e of base) { const f = buscar(e.sucursal, e.codigo, e.articulo); if (f) f.sistema += e.cantidad; }
  for (const t of movs)
    for (const l of t.lineas ?? []) {
      const cant = Number(String(l.cantidad).replace(/,/g, "")) || 0;
      if (!cant || (!l.articulo.trim() && !l.codigo.trim())) continue;
      const d = buscar(t.destino, l.codigo, l.articulo);
      if (d) d.entradas += cant;
      const o = buscar(t.origen, l.codigo, l.articulo);
      if (o) o.salidas += cant;
    }
  for (const v of ventas) { const f = buscar(v.sucursal, v.codigo, v.articulo); if (f) f.vendido += v.cantidad; }
  const out: Record<string, FilaInventario[]> = {};
  for (const [s, lista] of [...mapa.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    for (const f of lista) f.disponible = f.sistema + f.entradas - f.salidas - f.vendido;
    out[s] = lista.sort((a, b) => a.articulo.localeCompare(b.articulo));
  }
  return out;
}
