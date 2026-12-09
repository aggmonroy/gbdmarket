import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { actualizarNota, listarNotas } from "@/lib/formatos-registro.functions";
import { hoyPanama, puedeSolicitarAnulacion } from "@/lib/formatos-registro";
import { NOTAS, codigoNota, inicioDeMes, ordenarRango, type NotaFila } from "@/lib/notas-registro";
import { fechaCorta } from "@/lib/formatos";
import { Celda, Encabezado, imprimirHoja } from "./hoja";

type Sesion = { token: string; colaborador: { id: string; nombre: string; rol: string } };
type Acuse = { fecha_entrega: string; recibido_por: string; fecha_recibo: string };

/** Registro de notas enviadas: secuencia, destinatario, entrega y acuse de recibo; se imprime por rango de fechas. */
export function NotasPanel({ sesion, onVolver }: { sesion: Sesion; onVolver: () => void }) {
  const hoy = hoyPanama();
  const [desde, setDesde] = useState(inicioDeMes(hoy));
  const [hasta, setHasta] = useState(hoy);
  const [d, h] = ordenarRango(desde || hoy, hasta || hoy);
  const puedeEditar = puedeSolicitarAnulacion(sesion.colaborador.rol);

  const qc = useQueryClient();
  const listFn = useServerFn(listarNotas);
  const guardarFn = useServerFn(actualizarNota);
  const lista = useQuery({
    queryKey: ["registro-notas", d, h],
    queryFn: () => listFn({ data: { token: sesion.token, desde: d, hasta: h } }),
  });
  const guardar = useMutation({
    mutationFn: (v: Acuse & { id: string }) => guardarFn({ data: { token: sesion.token, ...v } }),
    onSuccess: () => {
      toast.success("Registro de la nota actualizado");
      void qc.invalidateQueries({ queryKey: ["registro-notas"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const notas = lista.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button variant="ghost" size="sm" onClick={onVolver}>
          <ArrowLeft className="mr-1 h-4 w-4" /> Volver a formatos
        </Button>
        <Button size="sm" onClick={() => imprimirHoja("landscape")} disabled={lista.isLoading}>
          <Printer className="mr-2 h-4 w-4" /> Imprimir registro
        </Button>
      </div>
      <div className="print:hidden">
        <h2 className="font-display text-lg font-bold">Registro de notas enviadas</h2>
        <p className="text-sm text-muted-foreground">
          Cada nota queda aquí al imprimirla o descargarla; desde enero recibe además su número en secuencia. Elige el rango de fechas, anota la entrega y quién
          recibió, e imprime el registro; lo que quede en blanco se puede llenar a mano.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <div>
          <Label htmlFor="notas-desde">Desde</Label>
          <Input id="notas-desde" type="date" value={desde} max={hoy} onChange={(e) => setDesde(e.target.value)} className="w-40" />
        </div>
        <div>
          <Label htmlFor="notas-hasta">Hasta</Label>
          <Input id="notas-hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="w-40" />
        </div>
        <p className="pb-2 text-sm text-muted-foreground" aria-live="polite">
          {lista.isLoading ? "Cargando…" : `${notas.length} ${notas.length === 1 ? "nota" : "notas"}`}
        </p>
      </div>
      {lista.isError && <p className="text-sm text-destructive print:hidden">No se pudo cargar el registro: {(lista.error as Error).message}</p>}

      <div className="overflow-x-auto rounded-md border border-border bg-background p-2 print:overflow-visible print:border-0 print:p-0">
        <div className="fmt-sheet fmt-sheet--landscape">
          <Encabezado seccion="Mueblería · Sección Línea Blanca" titulo="REGISTRO DE NOTAS ENVIADAS" />
          <div className="fmt-notas__rango">
            Del <b>{fechaCorta(d)}</b> al <b>{fechaCorta(h)}</b>
          </div>
          <table className="fmt-tabla fmt-notas">
            <colgroup>
              <col style={{ width: "13%" }} />
              <col style={{ width: "8%" }} />
              <col style={{ width: "13%" }} />
              <col style={{ width: "21%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "13%" }} />
              <col style={{ width: "12%" }} />
              <col style={{ width: "10%" }} />
            </colgroup>
            <thead>
              <tr>
                <th>N.º DE NOTA</th>
                <th>FECHA</th>
                <th>NOTA</th>
                <th>DESTINATARIO</th>
                <th>FECHA DE ENTREGA</th>
                <th>CONFECCIONADA POR</th>
                <th>RECIBIDO</th>
                <th>FECHA DE RECIBO</th>
              </tr>
            </thead>
            <tbody>
              {notas.map((n, i) => (
                <Fila key={n.id} pos={i + 1} nota={n} editable={puedeEditar && n.estado === "vigente"} onGuardar={(v) => guardar.mutate({ id: n.id, ...v })} />
              ))}
              {!lista.isLoading && notas.length === 0 && (
                <tr>
                  <td colSpan={8} className="c">
                    No hay notas en este rango de fechas.
                  </td>
                </tr>
              )}
              {lista.isLoading && (
                <tr>
                  <td colSpan={8} className="c">
                    <Loader2 className="inline h-4 w-4 animate-spin" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Fila({ nota: n, pos, editable, onGuardar }: { nota: NotaFila; pos: number; editable: boolean; onGuardar: (v: Acuse) => void }) {
  const guardado: Acuse = { fecha_entrega: n.fecha_entrega, recibido_por: n.recibido_por, fecha_recibo: n.fecha_recibo };
  const [v, setV] = useState<Acuse>(guardado);
  const set = (k: keyof Acuse) => (x: string) => setV((a) => ({ ...a, [k]: x }));
  // Se guarda al salir de la casilla, solo si cambió.
  const alSalir = () => {
    const limpio = { ...v, recibido_por: v.recibido_por.trim() };
    if ((Object.keys(guardado) as (keyof Acuse)[]).some((k) => limpio[k] !== guardado[k])) onGuardar(limpio);
  };
  const etiqueta = `nota de la fila ${pos}`;
  return (
    <tr className={n.estado === "vigente" ? undefined : "fmt-notas__anulada"}>
      <td className="c">
        <b>{codigoNota(n.formato, n.nota_numero, n.fecha_nota)}</b>
      </td>
      <td className="c">{fechaCorta(n.fecha_nota)}</td>
      <td>{NOTAS[n.formato]?.nombre ?? n.formato}</td>
      <td>
        {n.destinatario}
        {n.estado !== "vigente" && " (ANULADA)"}
      </td>
      {editable ? (
        <>
          <td onBlur={alSalir}>
            <Celda type="date" align="center" value={v.fecha_entrega} onChange={set("fecha_entrega")} label={`Fecha de entrega de la ${etiqueta}`} mostrar={fechaCorta(v.fecha_entrega)} />
          </td>
          <td>{n.confeccionada_por}</td>
          <td onBlur={alSalir}>
            <Celda value={v.recibido_por} onChange={set("recibido_por")} label={`Recibido por, ${etiqueta}`} />
          </td>
          <td onBlur={alSalir}>
            <Celda type="date" align="center" value={v.fecha_recibo} onChange={set("fecha_recibo")} label={`Fecha de recibo de la ${etiqueta}`} mostrar={fechaCorta(v.fecha_recibo)} />
          </td>
        </>
      ) : (
        <>
          <td className="c">{fechaCorta(n.fecha_entrega)}</td>
          <td>{n.confeccionada_por}</td>
          <td>{n.recibido_por}</td>
          <td className="c">{fechaCorta(n.fecha_recibo)}</td>
        </>
      )}
    </tr>
  );
}
