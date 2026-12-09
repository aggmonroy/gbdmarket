import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ShoppingCart } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { borrarPedidoPendiente, leerPedidoPendiente, type ArticuloPedido } from "@/lib/pedido-externo";
import { UNIDADES_PEDIDO, agregarArticulosAPedido, dinero, pedidoTieneArticulos, fechaLarga, hoyISO, lineaPedidoVacia, totalLineaPedido, totalPedido, type LineaPedido } from "@/lib/formatos";
import { ListaProveedoresCard } from "@/components/calculadora/ListaProveedoresCard";
import type { ArticuloCopiado } from "@/lib/lista-proveedores";
import { Celda, ControlFilas, EditorFormato, Encabezado, editarFila, nombreArchivo, useBorrador } from "./hoja";

type Pedido = { fecha: string; proveedor: string; lineas: LineaPedido[]; preparadoPor: string };
const crear = (): Pedido => ({
  fecha: hoyISO(),
  proveedor: "",
  lineas: Array.from({ length: 5 }, lineaPedidoVacia),
  preparadoPor: "",
});

/** Pedido a proveedor (formato_de_pedido.xlsx). El proveedor se escribe a mano. */
export function PedidoEditor({ onVolver }: { onVolver: () => void }) {
  const [p, setP, reiniciar] = useBorrador<Pedido>("gbd_formato_pedido", crear);
  const setLinea = (i: number, k: keyof LineaPedido, v: string) => setP((d) => ({ ...d, lineas: editarFila(d.lineas, i, k, v) }));

  const agregarDeLista = (arts: ArticuloCopiado[]) =>
    setP((d) => ({
      ...d,
      lineas: agregarArticulosAPedido(d.lineas, arts),
      proveedor: d.proveedor || (arts.find((a) => a.proveedor)?.proveedor ?? "").toUpperCase(),
    }));

  // Pedido enviado desde la lista de precios: se agrega una sola vez y se borra el pendiente.
  const [pendiente, setPendiente] = useState<ArticuloPedido[] | null>(null);
  const [preguntar, setPreguntar] = useState(false);
  const recibido = useRef(false);
  useEffect(() => {
    setPendiente(leerPedidoPendiente());
  }, []);
  const recibir = (arts: ArticuloPedido[], nuevo: boolean) => {
    if (recibido.current) return;
    recibido.current = true;
    borrarPedidoPendiente();
    if (nuevo) reiniciar();
    agregarDeLista(arts);
    setPreguntar(false);
    setPendiente(null);
    toast.success(arts.length === 1 ? "Se agregó 1 artículo al pedido" : `Se agregaron ${arts.length} artículos al pedido`);
  };
  useEffect(() => {
    if (!pendiente || recibido.current) return;
    // El borrador ya está cargado en este punto: si tiene artículos, se pregunta.
    if (pedidoTieneArticulos(p.lineas)) setPreguntar(true);
    else recibir(pendiente, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendiente]);

  return (
    <>
    <AlertDialog open={preguntar && !!pendiente}>
      <AlertDialogContent onEscapeKeyDown={(e) => e.preventDefault()}>
        <AlertDialogHeader>
          <AlertDialogTitle>Ya tienes un pedido empezado</AlertDialogTitle>
          <AlertDialogDescription>
            {pendiente?.length === 1
              ? "Llegó 1 artículo desde la lista de precios."
              : `Llegaron ${pendiente?.length ?? 0} artículos desde la lista de precios.`}{" "}
            ¿Los agrego al pedido que ya tienes o empiezo uno nuevo?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction className="border border-input bg-background text-foreground hover:bg-accent" onClick={() => pendiente && recibir(pendiente, true)}>
            Empezar pedido nuevo
          </AlertDialogAction>
          <AlertDialogAction onClick={() => pendiente && recibir(pendiente, false)}>Agregar al pedido actual</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <EditorFormato
      titulo="Pedido a proveedor"
      icono={ShoppingCart}
      orientacion="portrait"
      permitirPdf
      archivo={nombreArchivo(`pedido-${p.proveedor || "proveedor"}`, p.fecha)}
      ayuda="Escribe el nombre del proveedor a mano. El total de cada fila es cantidad × precio. Con la lista de precios de proveedores, el artículo copiado llena modelo, descripción y precio."
      onVolver={onVolver}
      onReiniciar={reiniciar}
      antes={
        <div className="print:hidden">
          <ListaProveedoresCard onAgregar={agregarDeLista} destino="el pedido" />
        </div>
      }
    >
      <Encabezado
        seccion="SECCIÓN MUEBLERÍA Y BORDADOS"
        titulo={
          <span className="fmt-inline">
            PEDIDO PARA
            <span className="fmt-w-60">
              <Celda value={p.proveedor} onChange={(v) => setP((d) => ({ ...d, proveedor: v.toUpperCase() }))} placeholder="(PROVEEDOR)" label="Proveedor" align="center" bold mostrar={p.proveedor || "(PROVEEDOR)"} />
            </span>
          </span>
        }
      >
        <div className="fmt-head__fecha">
          <span className="fmt-w-40">
            <Celda type="date" value={p.fecha} onChange={(v) => setP((d) => ({ ...d, fecha: v }))} mostrar={fechaLarga(p.fecha)} label="Fecha" align="center" />
          </span>
        </div>
      </Encabezado>
      <table className="fmt-tabla">
        <colgroup>
          <col style={{ width: "9%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "17%" }} />
          <col style={{ width: "34%" }} />
          <col style={{ width: "12%" }} />
          <col style={{ width: "14%" }} />
        </colgroup>
        <thead>
          <tr>
            <th colSpan={2}>CANTIDAD</th>
            <th>MODELO</th>
            <th>DESCRIPCIÓN</th>
            <th>PRECIO</th>
            <th>TOTAL</th>
          </tr>
        </thead>
        <tbody>
          {p.lineas.map((l, i) => (
            <tr key={i}>
              <td><Celda numero align="center" value={l.cantidad} onChange={(v) => setLinea(i, "cantidad", v)} label={`Cantidad fila ${i + 1}`} /></td>
              <td><Celda opciones={UNIDADES_PEDIDO} value={l.unidad} onChange={(v) => setLinea(i, "unidad", v)} label={`Unidad fila ${i + 1}`} align="center" /></td>
              <td><Celda value={l.modelo} onChange={(v) => setLinea(i, "modelo", v)} label={`Modelo fila ${i + 1}`} /></td>
              <td><Celda value={l.descripcion} onChange={(v) => setLinea(i, "descripcion", v)} label={`Descripción fila ${i + 1}`} /></td>
              <td><Celda numero align="right" value={l.precio} onChange={(v) => setLinea(i, "precio", v)} label={`Precio fila ${i + 1}`} /></td>
              <td className="r">{totalLineaPedido(l) ? dinero(totalLineaPedido(l)) : ""}</td>
            </tr>
          ))}
          <tr className="fmt-total">
            <td colSpan={5} className="r">TOTAL DEL PEDIDO B/.</td>
            <td className="r">{dinero(totalPedido(p.lineas))}</td>
          </tr>
        </tbody>
      </table>
      <ControlFilas
        onAgregar={() => setP((d) => ({ ...d, lineas: [...d.lineas, lineaPedidoVacia()] }))}
        onQuitar={() => setP((d) => ({ ...d, lineas: d.lineas.slice(0, -1) }))}
        puedeQuitar={p.lineas.length > 1}
      />
      <div className="fmt-firmas fmt-firmas--uno">
        <div className="fmt-firma">
          <div className="fmt-firma__v">
            <Celda value={p.preparadoPor} onChange={(v) => setP((d) => ({ ...d, preparadoPor: v }))} align="center" label="Preparado por" />
          </div>
          <div className="fmt-firma__pie">Preparado por</div>
        </div>
      </div>
    </EditorFormato>
    </>
  );
}
