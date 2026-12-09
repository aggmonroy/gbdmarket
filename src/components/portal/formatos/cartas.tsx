import { useEffect, useRef, useState } from "react";
import { Banknote, Camera, ClipboardPaste, FileWarning, Home, ImagePlus, Landmark, PiggyBank, RotateCw, X } from "lucide-react";
import { toast } from "sonner";
import { dinero, hoyISO, num, partesFecha, fechaCorta } from "@/lib/formatos";
import {
  CEDULA_CM,
  NOTA_MOROSA,
  ajusteCedula,
  bordeCedula,
  cedulaDePie,
  notaMorosaInicial,
  type NotaMorosa,
  type TipoNotaMorosa,
} from "@/lib/formatos-nuevos";
import type { AutorizacionDireccion } from "@/lib/expediente-credito";
import type { Setter } from "./requisitos";
import { Celda, EditorFormato, Encabezado, EnLinea, Raya, nombreArchivo, useBorrador } from "./hoja";
import { useEmitir } from "./registro-ctx";
import { hoyPanama } from "@/lib/formatos-registro";
import { codigoNota, numeraNota } from "@/lib/notas-registro";

const COOP = "Cooperativa de Servicios Integrales Gladys B. de Ducasa, R.L.";

/** "2026-12-09" → "9 de diciembre de 2026" */
function fechaCarta(fecha: string): string {
  const f = partesFecha(fecha);
  return f.dia ? `${f.dia} de ${f.mes} de ${f.anio}` : "";
}

const monto = (v: string) => (v.trim() ? dinero(num(v)) : "");

// ---------------------------------------------------------------- Foto de la cédula

/** Lado mayor de la copia reducida en la que se busca el borde de la cédula. */
const LADO_MUESTRA = 320;
/** Ancho final de la foto: 8.5 cm a ~380 puntos por pulgada. */
const ANCHO_FINAL = 1275;

function lienzo(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No se pudo leer la imagen");
  return { canvas, ctx };
}

/**
 * Recorta la foto por el borde de la cédula y la deja en la proporción exacta de 8.5 × 5.5 cm,
 * para que al imprimirla coincida con la cédula original. Si la cédula viene de pie, la acuesta.
 */
async function prepararFotoCedula(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const W = img.naturalWidth;
    const H = img.naturalHeight;

    // 1. Busca el borde en una copia pequeña.
    const k = Math.min(1, LADO_MUESTRA / Math.max(W, H, 1));
    const muestra = lienzo(W * k, H * k);
    muestra.ctx.drawImage(img, 0, 0, muestra.canvas.width, muestra.canvas.height);
    const borde = bordeCedula(
      muestra.ctx.getImageData(0, 0, muestra.canvas.width, muestra.canvas.height).data,
      muestra.canvas.width,
      muestra.canvas.height,
    );
    // Un punto hacia adentro, para no dejar una línea del fondo en la orilla.
    const caja = borde
      ? { x: (borde.x + 1) / k, y: (borde.y + 1) / k, w: Math.max(1, borde.w - 2) / k, h: Math.max(1, borde.h - 2) / k }
      : { x: 0, y: 0, w: W, h: H };

    // 2. Copia esa zona, acostándola si la cédula está de pie.
    const dePie = cedulaDePie(caja.w, caja.h);
    const zona = lienzo(dePie ? caja.h : caja.w, dePie ? caja.w : caja.h);
    if (dePie) {
      zona.ctx.translate(0, zona.canvas.height);
      zona.ctx.rotate(-Math.PI / 2);
    }
    zona.ctx.drawImage(img, caja.x, caja.y, caja.w, caja.h, 0, 0, caja.w, caja.h);

    // 3. La lleva a la proporción exacta de la cédula impresa.
    const r = ajusteCedula(zona.canvas.width, zona.canvas.height, Boolean(borde));
    const fin = lienzo(ANCHO_FINAL, (ANCHO_FINAL * CEDULA_CM.alto) / CEDULA_CM.ancho);
    fin.ctx.fillStyle = "#ffffff";
    fin.ctx.fillRect(0, 0, fin.canvas.width, fin.canvas.height);
    fin.ctx.drawImage(zona.canvas, r.sx, r.sy, r.sw, r.sh, 0, 0, fin.canvas.width, fin.canvas.height);
    return fin.canvas.toDataURL("image/jpeg", 0.88);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Da media vuelta a la foto (por si quedó de cabeza). */
async function girarFotoCedula(foto: string): Promise<string> {
  const img = new Image();
  img.src = foto;
  await img.decode();
  const { canvas, ctx } = lienzo(img.naturalWidth, img.naturalHeight);
  ctx.translate(canvas.width, canvas.height);
  ctx.rotate(Math.PI);
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.92);
}

function imagenPegada(data: DataTransfer | null): File | null {
  if (!data) return null;
  for (const it of Array.from(data.items ?? [])) {
    if (it.kind === "file" && it.type.startsWith("image/")) {
      const f = it.getAsFile();
      if (f) return f;
    }
  }
  return Array.from(data.files ?? []).find((f) => f.type.startsWith("image/")) ?? null;
}

/** Foto de la cédula: 8.5 × 5.5 cm, sin marco, con bordes redondeados, en la esquina inferior izquierda de la hoja carta. */
function FotoCedula({ foto, onChange }: { foto: string; onChange: (f: string) => void }) {
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const pegar = useRef<HTMLDivElement>(null);
  const [cargando, setCargando] = useState(false);

  async function usar(file: Blob | null | undefined) {
    if (camara.current) camara.current.value = "";
    if (galeria.current) galeria.current.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("El archivo no es una imagen");
      return;
    }
    setCargando(true);
    try {
      onChange(await prepararFotoCedula(file));
      toast.success("Foto de la cédula agregada y recortada");
    } catch {
      toast.error("No se pudo leer la foto");
    } finally {
      setCargando(false);
    }
  }
  const usarRef = useRef(usar);
  usarRef.current = usar;

  // Ctrl+V en cualquier parte del formato pone la foto copiada (p. ej. desde WhatsApp Web).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      const file = imagenPegada(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      void usarRef.current(file);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  const pedirPegadoManual = () => {
    pegar.current?.focus();
    toast.info('Mantén presionado el recuadro punteado y elige "Pegar".');
  };

  /** Botón «Pegar foto»: lee el portapapeles (pide permiso la primera vez). */
  async function pegarDesdeBoton() {
    if (!navigator.clipboard?.read) return pedirPegadoManual();
    try {
      for (const item of await navigator.clipboard.read()) {
        const tipo = item.types.find((t) => t.startsWith("image/"));
        if (tipo) return void (await usar(await item.getType(tipo)));
      }
      toast.error("No hay una foto copiada. En WhatsApp abre la foto, cópiala y vuelve a intentar.");
    } catch {
      pedirPegadoManual();
    }
  }

  /** Algunos teléfonos insertan la imagen pegada como <img> sin pasar el archivo: se recupera de ahí. */
  async function recogerPegado() {
    const box = pegar.current;
    const src = box?.querySelector("img")?.getAttribute("src");
    if (box) box.textContent = "";
    if (!src) return;
    try {
      await usar(await (await fetch(src)).blob());
    } catch {
      toast.error("No se pudo leer la foto pegada");
    }
  }

  return (
    <div className="fmt-cedula-zona">
      <input ref={camara} type="file" accept="image/*" capture="environment" hidden aria-label="Tomar foto de la cédula" onChange={(e) => void usar(e.target.files?.[0])} />
      <input ref={galeria} type="file" accept="image/*" hidden aria-label="Elegir foto de la cédula" onChange={(e) => void usar(e.target.files?.[0])} />
      {foto ? (
        <div className="fmt-cedula">
          <img src={foto} alt="Cédula de identidad" />
          <div className="fmt-noprint fmt-cedula__acciones">
            <button
              type="button"
              aria-label="Girar foto de la cédula"
              onClick={() => void girarFotoCedula(foto).then(onChange).catch(() => toast.error("No se pudo girar la foto"))}
            >
              <RotateCw size={14} />
            </button>
            <button type="button" aria-label="Quitar foto de la cédula" onClick={() => onChange("")}>
              <X size={14} />
            </button>
          </div>
        </div>
      ) : (
        <div className="fmt-noprint fmt-cedula fmt-cedula--vacia">
          <b>Foto de la cédula</b>
          <span>Se recorta sola por el borde y se imprime de 8.5 × 5.5 cm.</span>
          <div className="flex flex-wrap justify-center gap-1.5">
            <button type="button" className="fmt-btn" disabled={cargando} onClick={() => camara.current?.click()}>
              <Camera size={13} className="mr-1 inline" /> Tomar foto
            </button>
            <button type="button" className="fmt-btn" disabled={cargando} onClick={() => galeria.current?.click()}>
              <ImagePlus size={13} className="mr-1 inline" /> Elegir foto
            </button>
            <button type="button" className="fmt-btn" disabled={cargando} onClick={() => void pegarDesdeBoton()}>
              <ClipboardPaste size={13} className="mr-1 inline" /> Pegar foto
            </button>
          </div>
          <div
            ref={pegar}
            className="fmt-pegar fmt-cedula__pegar"
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-label="Pegar foto de la cédula"
            data-placeholder="O pega aquí la foto copiada (Ctrl+V o mantener presionado)"
            onInput={() => void recogerPegado()}
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Notas de morosidad

export function NotaMorosaEditor({ onVolver }: { onVolver: () => void }) {
  const [n, setN, reiniciar] = useBorrador<NotaMorosa>("gbd_formato_nota_morosa", notaMorosaInicial);
  const set = (k: Exclude<keyof NotaMorosa, "productos" | "tipo">) => (v: string) => setN((x) => ({ ...x, [k]: v }));
  const cfg = NOTA_MOROSA[n.tipo] ?? NOTA_MOROSA["no-vencida"];
  const productos = n.productos?.length ? n.productos : [""];
  const setProducto = (i: number, v: string) => setN((x) => ({ ...x, productos: productos.map((p, j) => (j === i ? v : p)) }));
  // El número sale de la secuencia automática al imprimir o descargar (las notas antiguas conservan el suyo).
  const { doc } = useEmitir();
  const numero = doc?.nota ? String(doc.nota) : (n.numero ?? "");

  return (
    <EditorFormato
      titulo="Nota de morosidad"
      icono={FileWarning}
      orientacion="portrait"
      archivo={nombreArchivo(`${codigoNota("nota-morosa", numero, n.fecha)}-${n.nombre || "cliente"}`)}
      ayuda="Elige si la morosidad es vencida o no vencida: la nota cambia sola al texto de cada caso. Desde enero el número de nota se asigna solo, en secuencia, al imprimir o descargar; antes, la nota lleva solo su fecha."
      onVolver={onVolver}
      onReiniciar={reiniciar}
      antes={
        <label className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/40 p-3 text-sm print:hidden">
          <span className="font-semibold">Tipo de morosidad:</span>
          <select
            aria-label="Tipo de morosidad"
            className="rounded-md border border-input bg-background px-3 py-1.5 text-sm"
            value={n.tipo}
            onChange={(e) => setN((x) => ({ ...x, tipo: e.target.value as TipoNotaMorosa }))}
          >
            {(Object.keys(NOTA_MOROSA) as TipoNotaMorosa[]).map((t) => (
              <option key={t} value={t}>
                {NOTA_MOROSA[t].opcion}
              </option>
            ))}
          </select>
        </label>
      }
    >
      <Encabezado seccion="Mueblería · Sección Línea Blanca" titulo={cfg.titulo} />
      <div className="fmt-escrito">
        <p className="fmt-escrito__codigo">
          <span aria-label="Código de la nota">{codigoNota("nota-morosa", numero, n.fecha)}</span>
          {!numero && numeraNota(hoyPanama()) && <span className="fmt-noprint fmt-escrito__nota-auto"> · el número se asigna al imprimir o descargar</span>}
        </p>
        <p>
          Las Tablas, <EnLinea ancho={210} type="date" value={n.fecha} onChange={set("fecha")} label="Fecha" mostrar={fechaCarta(n.fecha)} />
        </p>
        <div>
          <div>Señor(a):</div>
          <div>
            <EnLinea ancho={360} value={n.nombre} onChange={set("nombre")} label="Nombre del cliente" bold />
          </div>
          <div>
            # Cliente <EnLinea ancho={120} value={n.cliente} onChange={set("cliente")} label="Número de cliente" />
          </div>
          <div>E.S.M.</div>
        </div>
        <p>
          <b>Asunto: {cfg.asunto}</b>
        </p>
        <p>Respetado(a) cliente:</p>

        {n.tipo === "vencida" ? (
          <>
            <p>
              Por este medio le notificamos que el crédito que usted mantiene con la Mueblería de la {COOP} presenta una mora de B/.{" "}
              <EnLinea ancho={90} numero value={n.mora} onChange={set("mora")} label="Monto en mora" mostrar={monto(n.mora)} bold /> correspondiente a la factura
              # <EnLinea ancho={100} value={n.factura} onChange={set("factura")} label="Número de factura" bold />, próxima a vencer el{" "}
              <EnLinea ancho={130} type="date" value={n.vence} onChange={set("vence")} label="Fecha de vencimiento" mostrar={fechaCorta(n.vence)} /> ya que no se
              han recibido abonos desde el{" "}
              <EnLinea ancho={130} type="date" value={n.sinAbonosDesde} onChange={set("sinAbonosDesde")} label="Sin abonos desde" mostrar={fechaCorta(n.sinAbonosDesde)} />.
            </p>
            <p>
              Le recordamos que, conforme al contrato de retención de dominio firmado por usted el día{" "}
              <EnLinea ancho={130} type="date" value={n.contratoFecha} onChange={set("contratoFecha")} label="Fecha del contrato" mostrar={fechaCorta(n.contratoFecha)} />,
              al incurrir en mora usted pierde cualquier derecho sobre facilidades de pago y se le puede exigir la cancelación inmediata del saldo total. Esta
              situación ha sido reportada al área de Cobranza y Asesoría Legal, por lo que, de no recibir su pago o compromiso formal dentro de los próximos 15
              días hábiles, se procederá con la ejecución de las acciones legales correspondientes, incluyendo:
            </p>
            <ul className="fmt-escrito__lista">
              <li>Cobro judicial de la deuda con intereses y costas procesales.</li>
              <li>Aplicación de su letra de cambio firmada.</li>
              <li>Registro del historial negativo en el sistema crediticio interno y externo de la Cooperativa (APC).</li>
            </ul>
            <p>
              Le exhortamos a acercarse de manera inmediata a nuestras oficinas en Las Tablas o comunicarse al teléfono +507 6784-1941 para regularizar su
              situación y evitar mayores consecuencias.
            </p>
            <p>Se adjunta la documentación referente a su cuenta. Sin más que agregar y en espera de su pronta respuesta favorable, se despide.</p>
          </>
        ) : (
          <>
            <p>
              Nos dirigimos a usted en relación con el crédito que mantiene con la Mueblería de la {COOP}, correspondiente a la compra de:
            </p>
            <ul className="fmt-escrito__lista">
              {productos.map((p, i) => (
                <li key={i}>
                  <div className="fmt-celda-quitar">
                    <span>
                      <Celda value={p} onChange={(v) => setProducto(i, v)} label={`Producto ${i + 1}`} placeholder="Producto" bold />
                    </span>
                    {productos.length > 1 && (
                      <button
                        type="button"
                        className="fmt-noprint fmt-quitar"
                        aria-label={`Quitar producto ${i + 1}`}
                        onClick={() => setN((x) => ({ ...x, productos: productos.filter((_, j) => j !== i) }))}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <div className="fmt-noprint">
              <button type="button" className="fmt-btn" onClick={() => setN((x) => ({ ...x, productos: [...productos, ""] }))}>
                + Agregar producto
              </button>
            </div>
            <p>
              Al revisar su cuenta, observamos atrasos parciales o pagos incompletos, situación que de continuar podría causar el vencimiento del crédito y la
              pérdida del derecho de uso de los bienes, según lo establecido en el contrato de retención de dominio firmado por usted.
            </p>
            <p>
              Le recordamos que, en caso de incumplimiento o mora mayor a 30 días, la Cooperativa podrá proceder al retiro inmediato del bien de su domicilio,
              sin previo aviso adicional, conforme a lo dispuesto en las cláusulas 9, 12 y 14 del contrato de crédito.
            </p>
            <p>
              Para evitar esta medida, le instamos a realizar su abono correspondiente de inmediato o comunicarse con el departamento de Línea Blanca para
              acordar su regularización antes del vencimiento.
            </p>
            <p>
              Adjunto a esta nota se anexan el estado de cuenta y la factura correspondiente. Recuerde que esta gestión busca mantener su récord limpio y
              preservar su acceso a futuros créditos con nuestra institución.
            </p>
            <p>Sin más que agregar, agradecemos su pronta atención y cumplimiento.</p>
          </>
        )}

        <div className="fmt-escrito__firma">
          <div>Atentamente,</div>
          <div className="fmt-firma-carta__raya" />
          <div>
            <Celda value={n.firmante} onChange={set("firmante")} label="Nombre de quien firma" placeholder="Nombre" bold />
          </div>
          <div>
            <Celda value={n.cargo} onChange={set("cargo")} label="Cargo de quien firma" placeholder="Cargo" />
          </div>
          <div>SECCIÓN LÍNEA BLANCA.</div>
        </div>
      </div>
    </EditorFormato>
  );
}

// ---------------------------------------------------------------- Autorización de uso de dirección (no guarda registro)

export function AutorizacionDireccionEditor({ onVolver }: { onVolver: () => void }) {
  const [a, setA, reiniciar] = useBorrador<AutorizacionDireccion>("gbd_formato_autorizacion_direccion", () => ({
    fecha: hoyISO(),
    propNombre: "",
    propCedula: "",
    propTelefono: "",
    direccion: "",
    autNombre: "",
    autCedula: "",
    autTelefono: "",
  }));
  const set = (k: keyof AutorizacionDireccion) => (v: string) => setA((x) => ({ ...x, [k]: v }));
  return (
    <EditorFormato
      titulo="Autorización de uso de dirección domiciliaria"
      icono={Home}
      orientacion="portrait"
      archivo={nombreArchivo(`autorizacion-direccion-${a.autNombre || "cliente"}`, a.fecha)}
      ayuda="Se usa en el expediente de crédito. Todos los espacios son editables; lo que dejes en blanco se imprime con su raya para llenarlo a mano. Este formato no se guarda en el registro diario."
      onVolver={onVolver}
      onReiniciar={reiniciar}
    >
      <AutorizacionDireccionHoja a={a} setA={setA} />
    </EditorFormato>
  );
}

export function AutorizacionDireccionHoja({ a, setA }: { a: AutorizacionDireccion; setA: Setter<AutorizacionDireccion> }) {
  const set = (k: keyof AutorizacionDireccion) => (v: string) => setA((x) => ({ ...x, [k]: v }));
  return (
      <div className="fmt-escrito fmt-escrito--compacto">
        <div className="fmt-apc__tit">AUTORIZACIÓN DE USO DE DIRECCIÓN DOMICILIARIA</div>
        <div className="fmt-escrito__dato">
          <Raya label="Fecha:" type="date" value={a.fecha} onChange={set("fecha")} mostrar={fechaCorta(a.fecha)} />
        </div>
        <div>
          <div>Señores:</div>
          <div>Cooperativa Gladys B. de Ducasa, R.L.</div>
        </div>
        <p>Por este medio, yo:</p>
        <div className="fmt-bloque">
          <div className="fmt-bloque__tit">Datos del propietario de la vivienda</div>
          <Raya label="Nombre completo:" value={a.propNombre} onChange={set("propNombre")} />
          <Raya label="Cédula de identidad personal:" value={a.propCedula} onChange={set("propCedula")} />
          <Raya label="Teléfono:" value={a.propTelefono} onChange={set("propTelefono")} />
          <div>
            <b>Dirección exacta de residencia:</b>
          </div>
          <div className="fmt-ficha fmt-escrito__direccion">
            <Celda multilinea={2} value={a.direccion} onChange={set("direccion")} label="Dirección exacta de residencia" />
          </div>
        </div>
        <p>En pleno uso de mis facultades y de manera voluntaria, autorizo a:</p>
        <div className="fmt-bloque">
          <div className="fmt-bloque__tit">Datos de la persona autorizada</div>
          <Raya label="Nombre completo:" value={a.autNombre} onChange={set("autNombre")} />
          <Raya label="Cédula de identidad personal:" value={a.autCedula} onChange={set("autCedula")} />
          <Raya label="Teléfono:" value={a.autTelefono} onChange={set("autTelefono")} />
        </div>
        <p>
          Para que utilice la dirección antes descrita como referencia de residencia y domicilio personal en los trámites, solicitudes, referencias
          crediticias y cualquier otra gestión que realice ante la Cooperativa Gladys B. de Ducasa, R.L.
        </p>
        <p>Declaro que la información suministrada en esta autorización es verdadera y autorizo su verificación si fuese necesaria.</p>
        <p>Sin más que agregar, firmo la presente autorización en señal de conformidad.</p>
        <div className="fmt-escrito__firmas">
          <div className="fmt-bloque">
            <div className="fmt-bloque__tit">Firma del propietario de la vivienda</div>
            <div className="fmt-raya fmt-raya--firma">
              <span>Firma:</span>
              <span className="fmt-raya__v" />
            </div>
            <Raya label="Nombre:" value={a.propNombre} onChange={set("propNombre")} />
            <Raya label="Cédula:" value={a.propCedula} onChange={set("propCedula")} />
          </div>
          <div className="fmt-bloque">
            <div className="fmt-bloque__tit">Firma de la persona autorizada</div>
            <div className="fmt-raya fmt-raya--firma">
              <span>Firma:</span>
              <span className="fmt-raya__v" />
            </div>
            <Raya label="Nombre:" value={a.autNombre} onChange={set("autNombre")} />
            <Raya label="Cédula:" value={a.autCedula} onChange={set("autCedula")} />
          </div>
        </div>
      </div>
  );
}

// ---------------------------------------------------------------- Orden de confección de cheque

type OrdenCheque = {
  fecha: string;
  monto: string;
  cliente: string;
  favor: string;
  concepto: string;
  observacion: string;
  preparada: string;
  autoriza: string;
};

export function OrdenChequeEditor({ onVolver }: { onVolver: () => void }) {
  const [c, setC, reiniciar] = useBorrador<OrdenCheque>("gbd_formato_orden_cheque", () => ({
    fecha: hoyISO(),
    monto: "",
    cliente: "",
    favor: "",
    concepto: "",
    observacion: "",
    preparada: "",
    autoriza: "Elena Moreno",
  }));
  const set = (k: keyof OrdenCheque) => (v: string) => setC((x) => ({ ...x, [k]: v }));
  return (
    <EditorFormato
      titulo="Orden de confección de cheque"
      icono={Banknote}
      orientacion="portrait"
      archivo={nombreArchivo(`orden-cheque-${c.favor || "beneficiario"}`, c.fecha)}
      onVolver={onVolver}
      onReiniciar={reiniciar}
    >
      <Encabezado titulo="Orden de confección de cheque" />
      <div className="fmt-cheque">
        <div className="fmt-cheque__dos">
          <Raya label="Fecha:" type="date" value={c.fecha} onChange={set("fecha")} mostrar={fechaCarta(c.fecha)} />
          <div className="fmt-raya">
            <span>Por B/.:</span>
            <span className="fmt-raya__v">
              <Celda numero align="center" value={c.monto} onChange={set("monto")} label="Por B/." placeholder="0.00" mostrar={monto(c.monto)} bold />
            </span>
          </div>
        </div>
        <div className="fmt-cheque__dos">
          <span />
          <Raya label="Cliente:" value={c.cliente} onChange={set("cliente")} />
        </div>
        <Raya label="A favor de:" value={c.favor} onChange={set("favor")} />
        <div>
          <b>En concepto de:</b>
        </div>
        <Celda multilinea={3} value={c.concepto} onChange={set("concepto")} label="En concepto de" />
        <Raya label="Observación:" value={c.observacion} onChange={set("observacion")} />
        <div className="fmt-cheque__firmas">
          <div className="fmt-firma">
            <div className="fmt-firma__v">
              <Celda align="center" value={c.preparada} onChange={set("preparada")} label="Preparada por" />
            </div>
            <div className="fmt-firma__pie">Preparada por</div>
            <div className="fmt-cheque__sec">Sección Línea Blanca</div>
          </div>
          <div className="fmt-firma">
            <div className="fmt-firma__v" />
            <div className="fmt-firma__pie">Registrado por</div>
            <div className="fmt-cheque__sec">Sección de Contabilidad</div>
          </div>
          <div className="fmt-firma">
            <div className="fmt-firma__v">
              <Celda align="center" value={c.autoriza} onChange={set("autoriza")} label="Autoriza" />
            </div>
            <div className="fmt-firma__pie">Autoriza</div>
            <div className="fmt-cheque__sec">Gerente General</div>
          </div>
          <div className="fmt-firma">
            <div className="fmt-firma__v" />
            <div className="fmt-firma__pie">Revisado por</div>
            <div className="fmt-cheque__sec">Sección de Contabilidad</div>
          </div>
        </div>
      </div>
    </EditorFormato>
  );
}

// ---------------------------------------------------------------- Pignorar ahorros

type Pignorar = { fecha: string; nombre: string; asociado: string; monto: string; cuenta: string; cedula: string; foto: string };

export function PignorarAhorrosEditor({ onVolver }: { onVolver: () => void }) {
  const [p, setP, reiniciar] = useBorrador<Pignorar>("gbd_formato_pignorar_ahorros", () => ({
    fecha: hoyISO(),
    nombre: "",
    asociado: "",
    monto: "",
    cuenta: "",
    cedula: "",
    foto: "",
  }));
  const set = (k: keyof Pignorar) => (v: string) => setP((x) => ({ ...x, [k]: v }));
  return (
    <EditorFormato
      titulo="Nota para pignorar ahorros"
      icono={PiggyBank}
      orientacion="portrait"
      archivo={nombreArchivo(`pignorar-ahorros-${p.nombre || "asociado"}`, p.fecha)}
      ayuda="Llena los espacios sombreados y toma, elige o pega la foto de la cédula: se recorta sola por el borde y se imprime de 8.5 × 5.5 cm, sin marco, en la esquina inferior izquierda de la hoja carta."
      onVolver={onVolver}
      onReiniciar={reiniciar}
    >
      <div className="fmt-escrito fmt-escrito--carta">
        <p className="fmt-derecha">
          Las Tablas, <EnLinea ancho={220} type="date" value={p.fecha} onChange={set("fecha")} label="Fecha" mostrar={fechaCarta(p.fecha)} />
        </p>
        <div className="fmt-escrito__aire">
          <div>Señores</div>
          <div>Coop. de S/I Gladys B. de Ducasa, R.L.</div>
          <div>E. S. M.</div>
        </div>
        <p className="fmt-escrito__aire">Respetados Señores:</p>
        <p className="fmt-escrito__sangria">Reciba un atento saludo, deseándole éxito en sus múltiples funciones.</p>
        <p>
          Yo <EnLinea ancho={330} value={p.nombre} onChange={set("nombre")} label="Nombre del asociado" bold /> asociado{" "}
          <EnLinea ancho={110} value={p.asociado} onChange={set("asociado")} label="Número de asociado" bold /> solicito mediante esta nota, pignoren de mis
          ahorros el monto de B/. <EnLinea ancho={120} numero value={p.monto} onChange={set("monto")} label="Monto a pignorar" mostrar={monto(p.monto)} bold /> de
          la cuenta corriente <EnLinea ancho={130} value={p.cuenta} onChange={set("cuenta")} label="Cuenta corriente" bold />, los cuales servirán de garantía
          a una CXC que mantengo en Línea Blanca.
        </p>
        <p className="fmt-escrito__aire">Sin más que agregar por el momento, se despide de usted,</p>
        <div className="fmt-escrito__firma fmt-escrito__aire">
          <div>Atentamente,</div>
          <div className="fmt-firma-carta__raya" />
          <Raya label="NOMBRE:" value={p.nombre} onChange={set("nombre")} />
          <Raya label="Cédula:" value={p.cedula} onChange={set("cedula")} />
        </div>
        <div className="fmt-escrito__pie">
          <FotoCedula foto={p.foto ?? ""} onChange={set("foto")} />
        </div>
      </div>
    </EditorFormato>
  );
}

// ---------------------------------------------------------------- Transferencia de ahorros a CXC

type Transferencia = {
  fecha: string;
  nombre: string;
  asociado: string;
  cuenta: string;
  monto: string;
  factura: string;
  cliente: string;
  cedula: string;
  telefono: string;
  foto: string;
};

export function TransferenciaAhorrosEditor({ onVolver }: { onVolver: () => void }) {
  const [t, setT, reiniciar] = useBorrador<Transferencia>("gbd_formato_transferencia_ahorros", () => ({
    fecha: hoyISO(),
    nombre: "",
    asociado: "",
    cuenta: "",
    monto: "",
    factura: "",
    cliente: "",
    cedula: "",
    telefono: "",
    foto: "",
  }));
  const set = (k: keyof Transferencia) => (v: string) => setT((x) => ({ ...x, [k]: v }));
  return (
    <EditorFormato
      titulo="Autorización para transferencia de ahorros a CXC"
      icono={Landmark}
      orientacion="portrait"
      archivo={nombreArchivo(`transferencia-ahorros-${t.nombre || "asociado"}`, t.fecha)}
      ayuda="Llena los espacios sombreados y toma, elige o pega la foto de la cédula: se recorta sola por el borde y se imprime de 8.5 × 5.5 cm, sin marco, en la esquina inferior izquierda de la hoja carta."
      onVolver={onVolver}
      onReiniciar={reiniciar}
    >
      <div className="fmt-escrito fmt-escrito--carta">
        <p>
          Las Tablas, <EnLinea ancho={220} type="date" value={t.fecha} onChange={set("fecha")} label="Fecha" mostrar={fechaCarta(t.fecha)} />
        </p>
        <div className="fmt-escrito__aire">
          <div>Señores</div>
          <div>Cooperativa de S/I Gladys B. de Ducasa, R.L.</div>
          <div>E. S. D.</div>
        </div>
        <p>
          <b>Asunto: Solicitud de transferencia de ahorros para abono a cuenta por cobrar</b>
        </p>
        <p>Respetados señores:</p>
        <p>Reciban un cordial saludo, deseándoles éxitos en sus labores diarias.</p>
        <p>
          Por este medio, yo <EnLinea ancho={320} value={t.nombre} onChange={set("nombre")} label="Nombre del asociado" bold />, asociado(a) N.°{" "}
          <EnLinea ancho={100} value={t.asociado} onChange={set("asociado")} label="Número de asociado" bold />, solicito muy respetuosamente que se transfiera
          de mi cuenta corriente de ahorros N.° <EnLinea ancho={120} value={t.cuenta} onChange={set("cuenta")} label="Cuenta de ahorros" bold /> la suma de
          B/. <EnLinea ancho={110} numero value={t.monto} onChange={set("monto")} label="Suma a transferir" mostrar={monto(t.monto)} bold />, la cual será
          destinada al abono de una Cuenta por Cobrar (CXC) que mantengo en la Sección de Línea Blanca, correspondiente a la Factura N.°{" "}
          <EnLinea ancho={110} value={t.factura} onChange={set("factura")} label="Número de factura" bold /> y Cliente N.°{" "}
          <EnLinea ancho={110} value={t.cliente} onChange={set("cliente")} label="Número de cliente" bold />.
        </p>
        <p>Agradezco de antemano su colaboración y atención a la presente solicitud.</p>
        <p>Sin más que agregar, me despido atentamente,</p>
        <div className="fmt-escrito__firma fmt-escrito__aire">
          <div>Atentamente,</div>
          <div className="fmt-firma-carta__raya" />
          <div>Firma del Asociado(a)</div>
          <Raya label="Cédula:" value={t.cedula} onChange={set("cedula")} />
          <Raya label="Teléfono:" value={t.telefono} onChange={set("telefono")} />
        </div>
        <div className="fmt-escrito__pie">
          <FotoCedula foto={t.foto ?? ""} onChange={set("foto")} />
        </div>
      </div>
    </EditorFormato>
  );
}
