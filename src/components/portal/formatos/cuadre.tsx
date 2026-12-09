import { Scale } from "lucide-react";
import { dinero, fechaCorta, sumarComprobantes } from "@/lib/formatos";
import { CUENTAS_NT, calcularCuadreNT, cuadreNtInicial, type CuadreNT, type FilaAsientoNT, type FilaVentaNT } from "@/lib/formatos-nuevos";
import { Celda, EditorFormato, Raya, editarFila, nombreArchivo, useBorrador } from "./hoja";

/** Monto que vale 0 mientras está vacío; admite sumas (+10+15). */
function Monto({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return <Celda numero suma align="right" value={value} onChange={onChange} label={label} placeholder="0.00" mostrar={dinero(sumarComprobantes(value))} />;
}

function Asiento({
  titulo,
  filas,
  totales,
  onChange,
}: {
  titulo: string;
  filas: FilaAsientoNT[];
  totales: { debito: number; credito: number };
  onChange: (fs: FilaAsientoNT[]) => void;
}) {
  return (
    <table className="fmt-tabla fmt-compacta fmt-nt">
      <colgroup>
        <col style={{ width: "28%" }} />
        <col />
        <col style={{ width: "19%" }} />
        <col style={{ width: "19%" }} />
      </colgroup>
      <thead>
        <tr>
          <th colSpan={4}>{titulo}</th>
        </tr>
        <tr>
          <th>Cuenta</th>
          <th>Nombre</th>
          <th>Débito</th>
          <th>Crédito</th>
        </tr>
      </thead>
      <tbody>
        {filas.map((f, i) => {
          const fija = i < CUENTAS_NT.length;
          return (
            <tr key={i}>
              <td>{fija ? f.codigo : <Celda value={f.codigo} onChange={(v) => onChange(editarFila(filas, i, "codigo", v))} label={`${titulo}: cuenta, fila ${i + 1}`} />}</td>
              <td>{fija ? f.nombre : <Celda value={f.nombre} onChange={(v) => onChange(editarFila(filas, i, "nombre", v))} label={`${titulo}: nombre, fila ${i + 1}`} />}</td>
              <td className="r">
                <Monto value={f.debito} onChange={(v) => onChange(editarFila(filas, i, "debito", v))} label={`${titulo}: débito, ${f.nombre || `fila ${i + 1}`}`} />
              </td>
              <td className="r">
                <Monto value={f.credito} onChange={(v) => onChange(editarFila(filas, i, "credito", v))} label={`${titulo}: crédito, ${f.nombre || `fila ${i + 1}`}`} />
              </td>
            </tr>
          );
        })}
        <tr className="fmt-total">
          <td colSpan={2} className="r">
            TOTAL
          </td>
          <td className="r" data-testid={`${titulo}-debito`}>{dinero(totales.debito)}</td>
          <td className="r" data-testid={`${titulo}-credito`}>{dinero(totales.credito)}</td>
        </tr>
      </tbody>
    </table>
  );
}

export function CuadreNtEditor({ onVolver }: { onVolver: () => void }) {
  const [c, setC, reiniciar] = useBorrador<CuadreNT>("gbd_formato_cuadre_nt", cuadreNtInicial);
  const r = calcularCuadreNT(c);
  const setVenta = (i: number, k: keyof FilaVentaNT) => (v: string) => setC((x) => ({ ...x, ventas: editarFila(x.ventas, i, k, v) }));
  return (
    <EditorFormato
      titulo="Cuadre de NT"
      icono={Scale}
      orientacion="portrait"
      archivo={nombreArchivo("cuadre-nt", c.fecha)}
      ayuda="Todos los montos empiezan en 0. Escribe las ventas y costos por producto y los débitos y créditos; los totales se calculan solos. Admite sumas como +10+15."
      onVolver={onVolver}
      onReiniciar={reiniciar}
    >
      <div className="fmt-nt__head">
        <b>CUADRE DE NT</b>
        <div className="fmt-nt__fecha">
          <Raya label="Fecha:" type="date" value={c.fecha} onChange={(v) => setC((x) => ({ ...x, fecha: v }))} mostrar={fechaCorta(c.fecha)} />
        </div>
      </div>
      <div className="fmt-nt__cuerpo">
        <table className="fmt-tabla fmt-compacta fmt-nt">
          <colgroup>
            <col style={{ width: "15%" }} />
            <col />
            <col />
            <col />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th colSpan={5}>VENTAS POR PRODUCTOS</th>
            </tr>
            <tr>
              <th rowSpan={2}>N°</th>
              <th colSpan={2}>VENTAS</th>
              <th colSpan={2}>COSTOS (INVENTARIO - COMPRAS)</th>
            </tr>
            <tr>
              <th>Bordados</th>
              <th>Línea Blanca</th>
              <th>Bordados</th>
              <th>Línea Blanca</th>
            </tr>
          </thead>
          <tbody>
            {c.ventas.map((f, i) => (
              <tr key={i}>
                <td className="c">{i + 1}</td>
                <td className="r"><Monto value={f.ventaBordados} onChange={setVenta(i, "ventaBordados")} label={`Venta bordados, producto ${i + 1}`} /></td>
                <td className="r"><Monto value={f.ventaLinea} onChange={setVenta(i, "ventaLinea")} label={`Venta línea blanca, producto ${i + 1}`} /></td>
                <td className="r"><Monto value={f.costoBordados} onChange={setVenta(i, "costoBordados")} label={`Costo bordados, producto ${i + 1}`} /></td>
                <td className="r"><Monto value={f.costoLinea} onChange={setVenta(i, "costoLinea")} label={`Costo línea blanca, producto ${i + 1}`} /></td>
              </tr>
            ))}
            <tr className="fmt-total">
              <td className="c" rowSpan={3}>TOTAL</td>
              <td className="r" data-testid="nt-venta-bordados">{dinero(r.ventaBordados)}</td>
              <td className="r" data-testid="nt-venta-linea">{dinero(r.ventaLinea)}</td>
              <td className="r" data-testid="nt-costo-bordados">{dinero(r.costoBordados)}</td>
              <td className="r" data-testid="nt-costo-linea">{dinero(r.costoLinea)}</td>
            </tr>
            <tr className="fmt-sub">
              <td className="c">Bordados</td>
              <td className="c">Línea Blanca</td>
              <td className="c">Bordados</td>
              <td className="c">Línea Blanca</td>
            </tr>
            <tr className="fmt-total">
              <td className="c" colSpan={2} data-testid="nt-total-ventas">{dinero(r.totalVentas)}</td>
              <td className="c" colSpan={2} data-testid="nt-total-costos">{dinero(r.totalCostos)}</td>
            </tr>
          </tbody>
        </table>
        <div className="fmt-nt__asientos">
          <Asiento titulo="PRE-NT" filas={c.preNt} totales={r.preNt} onChange={(fs) => setC((x) => ({ ...x, preNt: fs }))} />
          <Asiento titulo="CORRECCIÓN" filas={c.correccion} totales={r.correccion} onChange={(fs) => setC((x) => ({ ...x, correccion: fs }))} />
        </div>
      </div>
    </EditorFormato>
  );
}
