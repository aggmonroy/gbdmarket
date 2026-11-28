import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Boxes, FileUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { MovimientoTraslado } from "@/lib/formatos";
import {
  inventarioCompleto,
  itemsDePdf,
  leerInventarioSistema,
  leerReporteVentas,
  mapaBodegas,
  type ExistenciaSistema,
  type LineaVenta,
} from "@/lib/inventario-pdf";
import {
  listarArchivosInventario,
  listarTrasladosInventario,
  subirArchivoInventario,
} from "@/lib/formatos-registro.functions";

type Archivos = Awaited<ReturnType<typeof listarArchivosInventario>>;
type Pendiente =
  | { tipo: "inventario"; archivo: string; filas: ExistenciaSistema[] }
  | { tipo: "ventas"; archivo: string; filas: LineaVenta[] };

/** Inventario por sucursal: inventario del sistema + traslados − reportes de ventas. */
export function InventarioPanel({ token, onVolver }: { token: string; onVolver: () => void }) {
  const [movs, setMovs] = useState<MovimientoTraslado[] | null>(null);
  const [arch, setArch] = useState<Archivos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [pend, setPend] = useState<Pendiente | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(() => {
    Promise.all([listarTrasladosInventario({ data: { token } }), listarArchivosInventario({ data: { token } })])
      .then(([m, a]) => { setMovs(m); setArch(a); })
      .catch((e) => setError(e instanceof Error ? e.message : "No se pudo cargar el inventario"));
  }, [token]);
  useEffect(cargar, [cargar]);

  const base = (arch?.base?.filas ?? []) as ExistenciaSistema[];
  // Los traslados anteriores al inventario del sistema ya están incluidos en él.
  const movsVig = useMemo(
    () => (movs ?? []).filter((m) => !arch?.base || m.fecha >= arch.base.fecha),
    [movs, arch],
  );
  const inv = useMemo(
    () => inventarioCompleto(base, movsVig, (arch?.ventas ?? []) as LineaVenta[]),
    [base, movsVig, arch],
  );
  const sucursalesConocidas = useMemo(
    () => [...new Set(["Las Tablas", "Tonosí", "Casa Matriz", "El Progreso", ...Object.keys(inv)])],
    [inv],
  );

  const leer = async (tipo: "inventario" | "ventas", file: File | undefined) => {
    if (!file) return;
    setError(null); setAviso(null); setOcupado(true);
    try {
      const items = await itemsDePdf(file);
      if (tipo === "inventario") {
        const filas = leerInventarioSistema(items);
        if (!filas.length) throw new Error("No encontré artículos. ¿Es el «Listado de Valorización» del sistema?");
        setPend({ tipo, archivo: file.name, filas });
      } else {
        const filas = leerReporteVentas(items, mapaBodegas(base));
        if (!filas.length) throw new Error("No encontré artículos vendidos. ¿Es el «Reporte de Ventas»?");
        setPend({ tipo, archivo: file.name, filas });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer el PDF");
    } finally {
      setOcupado(false);
    }
  };

  const guardar = async () => {
    if (!pend) return;
    setOcupado(true); setError(null);
    try {
      const r = await subirArchivoInventario({ data: { token, ...pend } as any });
      setAviso(`Guardado como ${r.numero}.`);
      setPend(null);
      cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setOcupado(false);
    }
  };

  const facturas = useMemo(() => {
    if (pend?.tipo !== "ventas") return [];
    const m = new Map<string, { factura: string; cajero: string; sucursal: string; lineas: number; unidades: number }>();
    for (const l of pend.filas) {
      const f = m.get(l.factura) ?? { factura: l.factura, cajero: l.cajero ?? "", sucursal: l.sucursal, lineas: 0, unidades: 0 };
      f.lineas++; f.unidades += l.cantidad;
      m.set(l.factura, f);
    }
    return [...m.values()];
  }, [pend]);
  const cambiarSucursal = (factura: string, sucursal: string) =>
    setPend((p) => (p?.tipo === "ventas" ? { ...p, filas: p.filas.map((l) => (l.factura === factura ? { ...l, sucursal } : l)) } : p));

  const filtro = q.trim().toLowerCase();
  const sucursales = Object.keys(inv);

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onVolver}>
        <ArrowLeft className="mr-1 h-4 w-4" /> Volver a formatos
      </Button>
      <div>
        <h2 className="flex items-center gap-2 font-display text-xl font-bold">
          <Boxes className="h-5 w-5 text-primary" /> Inventario por sucursal
        </h2>
        <p className="text-sm text-muted-foreground">
          Disponible = inventario del sistema + recibido por traslados − enviado − vendido. Los traslados y reportes
          anulados o eliminados no cuentan.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardContent className="space-y-2 pt-4">
            <p className="font-semibold">Inventario consolidado del sistema</p>
            <p className="text-xs text-muted-foreground">
              {arch?.base
                ? `Vigente: ${arch.base.archivo} (${arch.base.numero}, ${arch.base.fecha}). Al subir otro, reemplaza a este.`
                : "Aún no se ha subido. Sube el PDF «Listado de Valorización»."}
            </p>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted">
              <FileUp className="h-4 w-4" /> Subir inventario (PDF)
              <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={ocupado}
                onChange={(e) => { leer("inventario", e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2 pt-4">
            <p className="font-semibold">Reporte de ventas (cierre diario)</p>
            <p className="text-xs text-muted-foreground">
              {arch?.reportes.length
                ? `${arch.reportes.length} reporte(s) descontados desde el último inventario.`
                : "Sin reportes desde el último inventario."}{" "}
              Una factura repetida no se descuenta dos veces.
            </p>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted">
              <FileUp className="h-4 w-4" /> Subir reporte de ventas (PDF)
              <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={ocupado}
                onChange={(e) => { leer("ventas", e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </CardContent>
        </Card>
      </div>

      {ocupado && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Procesando…</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {aviso && <p className="text-sm text-primary">{aviso}</p>}

      {pend && (
        <Card className="border-primary">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Revisar antes de guardar · {pend.archivo}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {pend.tipo === "inventario" ? (
              <p className="text-sm">
                {pend.filas.length} artículos,{" "}
                {Object.entries(
                  pend.filas.reduce<Record<string, number>>((a, f) => ({ ...a, [f.sucursal]: (a[f.sucursal] ?? 0) + f.cantidad }), {}),
                ).map(([s, n]) => `${s}: ${n} unidades`).join(" · ")}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <p className="mb-2 text-sm text-muted-foreground">
                  La sucursal se propone según quién facturó. Cámbiala si la venta fue de otra sucursal.
                </p>
                <table className="w-full text-sm">
                  <thead className="text-left text-muted-foreground">
                    <tr><th className="py-1 pr-2">Factura</th><th className="py-1 pr-2">Cajero</th><th className="py-1 pr-2 text-right">Unidades</th><th className="py-1">Sucursal</th></tr>
                  </thead>
                  <tbody>
                    {facturas.map((f) => (
                      <tr key={f.factura} className="border-t">
                        <td className="py-1 pr-2">{f.factura}</td>
                        <td className="py-1 pr-2">{f.cajero || "—"}</td>
                        <td className="py-1 pr-2 text-right">{f.unidades}</td>
                        <td className="py-1">
                          <Input aria-label={`Sucursal de la factura ${f.factura}`} list="inv-sucursales" value={f.sucursal}
                            onChange={(e) => cambiarSucursal(f.factura, e.target.value)} className="h-8" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <datalist id="inv-sucursales">{sucursalesConocidas.map((s) => <option key={s} value={s} />)}</datalist>
              </div>
            )}
            <div className="flex gap-2">
              <Button onClick={guardar} disabled={ocupado}>Guardar</Button>
              <Button variant="outline" onClick={() => setPend(null)} disabled={ocupado}>Cancelar</Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Input placeholder="Buscar artículo o código" value={q} onChange={(e) => setQ(e.target.value)} />
      {(!movs || !arch) && !error && <p className="text-sm text-muted-foreground">Cargando…</p>}
      {movs && arch && sucursales.length === 0 && <p className="text-sm text-muted-foreground">Aún no hay inventario ni traslados.</p>}
      {sucursales.map((s) => {
        const filas = (inv[s] ?? []).filter(
          (e) => !filtro || e.articulo.toLowerCase().includes(filtro) || e.codigo.toLowerCase().includes(filtro),
        );
        if (!filas.length) return null;
        return (
          <Card key={s}>
            <CardHeader className="pb-2"><CardTitle className="text-base">{s}</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="py-1 pr-2">Artículo</th><th className="py-1 pr-2">Código</th>
                    <th className="py-1 pr-2 text-right">Sistema</th><th className="py-1 pr-2 text-right">Recibido</th>
                    <th className="py-1 pr-2 text-right">Enviado</th><th className="py-1 pr-2 text-right">Vendido</th>
                    <th className="py-1 text-right">Disponible</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((e, i) => (
                    <tr key={`${e.codigo}|${e.articulo}|${i}`} className="border-t">
                      <td className="py-1 pr-2">{e.articulo || "—"}</td>
                      <td className="py-1 pr-2">{e.codigo || "—"}</td>
                      <td className="py-1 pr-2 text-right">{e.sistema}</td>
                      <td className="py-1 pr-2 text-right">{e.entradas}</td>
                      <td className="py-1 pr-2 text-right">{e.salidas}</td>
                      <td className="py-1 pr-2 text-right">{e.vendido}</td>
                      <td className={`py-1 text-right font-semibold ${e.disponible < 0 ? "text-destructive" : ""}`}>{e.disponible}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
