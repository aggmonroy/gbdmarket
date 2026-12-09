import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ClipboardPaste, Download, ImagePlus, Loader2, Printer, RotateCcw, X, type LucideIcon } from "lucide-react";
import logo from "@/assets/logo-cooperativa-gbd.png";
import logoMembrete from "@/assets/logo-membrete-notas.png";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { entregarFormatoPdf, generarFormatoPdf } from "@/lib/formato-pdf";
import { cn } from "@/lib/utils";
import { paginasComprobantes } from "@/lib/comprobantes-paginas";
import { ESTADO_DOCUMENTO_LABEL } from "@/lib/formatos-registro";
import { MarcaDocumento, useAnexosRegistrables, useEmitir, useRegistrable } from "./registro-ctx";

export type Orientacion = "portrait" | "landscape";

/**
 * Borrador del formato en esta pestaña (se borra al cerrar el navegador).
 * Al imprimir o descargar, el contenido se guarda en el registro diario de documentos.
 */
export function useBorrador<T extends object>(clave: string, crear: () => T) {
  const crearRef = useRef(crear);
  crearRef.current = crear;
  const [datos, setDatos] = useState<T>(crear);
  const cargado = useRef(false);
  // El estado inicial (formato en blanco) nunca se guarda: así no pisa un borrador que aún se está cargando.
  const inicial = useRef(datos);
  const { reabierto, olvidar } = useRegistrable<T>(clave, datos, (guardado) =>
    setDatos({ ...crearRef.current(), ...(guardado as object) } as T),
  );
  useEffect(() => {
    // Un documento abierto desde el registro no reemplaza el borrador en curso.
    if (reabierto) return;
    try {
      const raw = sessionStorage.getItem(clave);
      if (raw) setDatos({ ...crearRef.current(), ...JSON.parse(raw) });
    } catch {
      sessionStorage.removeItem(clave);
    }
    cargado.current = true;
  }, [clave, reabierto]);
  useEffect(() => {
    if (!cargado.current || reabierto || datos === inicial.current) return;
    try {
      sessionStorage.setItem(clave, JSON.stringify(datos));
    } catch {
      /* almacenamiento lleno: el formato sigue funcionando sin borrador */
    }
  }, [clave, datos, reabierto]);
  const reiniciar = () => {
    olvidar();
    setDatos(crearRef.current());
  };
  return [datos, setDatos, reiniciar] as const;
}

/** Imprime solo la hoja del formato en carta con la orientación indicada. */
export function imprimirHoja(orientacion: Orientacion) {
  const root = document.documentElement;
  const style = document.createElement("style");
  style.textContent = `@page { size: letter ${orientacion}; margin: 10mm; }`;
  document.head.appendChild(style);
  root.classList.add("print-formato");
  const limpiar = () => {
    root.classList.remove("print-formato");
    style.remove();
    window.removeEventListener("afterprint", limpiar);
  };
  window.addEventListener("afterprint", limpiar);
  window.print();
}

/** Genera una imagen PNG de la hoja tal como se imprime y la comparte (móvil) o descarga. */
export async function descargarHoja(el: HTMLElement, filename: string, titulo: string) {
  el.classList.add("fmt-exporting");
  try {
    await document.fonts.ready;
    await Promise.all(
      Array.from(el.querySelectorAll("img")).map((img) => img.decode?.().catch(() => undefined)),
    );
    const { default: html2canvas } = await import("html2canvas-pro");
    // Limita el tamaño del lienzo (~16 MP) para que funcione también en iPhone.
    const area = Math.max(1, el.scrollWidth * el.scrollHeight);
    const scale = Math.max(1, Math.min(3, Math.sqrt(16_000_000 / area)));
    const canvas = await html2canvas(el, { scale, backgroundColor: "#ffffff", logging: false });
    const blob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error("No se pudo generar la imagen"))), "image/png"),
    );
    const file = new File([blob], filename, { type: "image/png" });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: titulo });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } finally {
    el.classList.remove("fmt-exporting");
  }
}

export const nombreArchivo = (base: string, fecha?: string) =>
  `${base}${fecha ? `-${fecha}` : ""}.png`.replace(/[^\w.-]+/g, "-").toLowerCase();

/** Barra, ayuda y hoja editable de un formato. La hoja misma es el formulario. */
export function EditorFormato({
  titulo,
  icono: Icono,
  orientacion,
  archivo,
  ayuda,
  onVolver,
  onReiniciar,
  antes,
  despues,
  permitirPdf = false,
  children,
}: {
  titulo: string;
  icono: LucideIcon;
  orientacion: Orientacion;
  archivo: string;
  ayuda?: ReactNode;
  onVolver: () => void;
  onReiniciar: () => void;
  antes?: ReactNode;
  despues?: ReactNode;
  permitirPdf?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [pdfListo, setPdfListo] = useState<{ blob: Blob; nombre: string } | null>(null);
  const { doc, emitir, registra } = useEmitir();

  async function prepararPdf() {
    if (!ref.current) return;
    setBusy(true);
    try {
      await emitir();
      const blob = await generarFormatoPdf(ref.current);
      setPdfListo({ blob, nombre: archivo.replace(/\.png$/i, ".pdf") });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo generar el PDF");
    } finally {
      setBusy(false);
    }
  }

  async function descargar() {
    if (!ref.current) return;
    setBusy(true);
    try {
      await emitir();
      await descargarHoja(ref.current, archivo, titulo);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo generar la imagen");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Dialog open={!!pdfListo} onOpenChange={(open) => { if (!open) setPdfListo(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Pedido listo para descargar</DialogTitle></DialogHeader>
          <Button onClick={() => {
            if (!pdfListo) return;
            void entregarFormatoPdf(pdfListo.blob, pdfListo.nombre).catch(() => toast.error("No se pudo descargar el PDF"));
          }}><Download className="mr-2 h-4 w-4" /> Guardar PDF</Button>
        </DialogContent>
      </Dialog>
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button variant="ghost" size="sm" onClick={onVolver}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Volver a formatos
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (window.confirm("¿Borrar lo escrito y volver al formato original?")) onReiniciar();
            }}
          >
            <RotateCcw className="mr-2 h-4 w-4" /> Restablecer
          </Button>
          <Button variant="outline" size="sm" onClick={descargar} disabled={busy}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
            Descargar imagen
          </Button>
          {permitirPdf && (
            <Button variant="outline" size="sm" onClick={prepararPdf} disabled={busy}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              Descargar PDF
            </Button>
          )}
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await emitir();
              setBusy(false);
              imprimirHoja(orientacion);
            }}
          >
            <Printer className="mr-2 h-4 w-4" /> Imprimir
          </Button>
        </div>
      </div>
      {registra ? (
        <AvisoDocumento doc={doc} />
      ) : (
        <p className="text-xs text-muted-foreground print:hidden">Este formato no se guarda en el registro diario.</p>
      )}
      <div className="print:hidden">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <Icono className="h-5 w-5 text-primary" /> {titulo}
        </h2>
        <p className="text-sm text-muted-foreground">
          {ayuda ?? "Escribe directamente sobre el formato; las zonas sombreadas son editables."}
        </p>
      </div>
      {antes}
      <div className="overflow-x-auto rounded-md border border-border bg-background p-2 print:overflow-visible print:border-0 print:p-0">
        <div ref={ref} className={cn("fmt-sheet", orientacion === "landscape" && "fmt-sheet--landscape")}>
          {children}
          <MarcaDocumento doc={doc} />
        </div>
      </div>
      {despues}
    </div>
  );
}

/** Aviso del documento del registro diario que está abierto. */
export function AvisoDocumento({ doc }: { doc: ReturnType<typeof useEmitir>["doc"] }) {
  if (!doc) {
    return (
      <p className="text-xs text-muted-foreground print:hidden">
        Al imprimir o descargar, el documento queda guardado en el registro diario.
      </p>
    );
  }
  return (
    <div
      className={cn(
        "rounded-md border px-3 py-2 text-sm print:hidden",
        doc.estado === "vigente" ? "border-border bg-muted/40" : "border-destructive/40 bg-destructive/10 text-destructive",
      )}
    >
      <b>Documento Nº {doc.numero}</b> · {ESTADO_DOCUMENTO_LABEL[doc.estado]}
      {doc.estado === "vigente"
        ? doc.modo === "reabierto"
          ? " · abierto desde el registro. Si lo imprimes sin cambios cuenta como reimpresión; si lo cambias, se guarda como documento nuevo."
          : " · guardado en el registro diario. Si vuelves a imprimir, se actualiza este mismo documento."
        : " · se imprime con la marca correspondiente y no se vuelve a registrar."}
    </div>
  );
}

export type CeldaProps = {
  value: string;
  onChange: (v: string) => void;
  /** Texto que se ve al imprimir o descargar (por defecto el mismo valor). */
  mostrar?: ReactNode;
  align?: "left" | "center" | "right";
  type?: "text" | "date" | "time";
  numero?: boolean;
  /** Celda numérica que admite sumas de varios comprobantes (+10+15+20). */
  suma?: boolean;
  multilinea?: number;
  opciones?: readonly string[];
  /** Sugerencias para elegir, permitiendo también escribir otro valor. */
  sugerencias?: readonly string[];
  placeholder?: string;
  label?: string;
  className?: string;
  bold?: boolean;
};

/** Campo editable dentro de la hoja; al imprimir/descargar se reemplaza por texto plano. */
export function Celda({
  value,
  onChange,
  mostrar,
  align = "left",
  type = "text",
  numero,
  suma,
  multilinea,
  opciones,
  sugerencias,
  placeholder,
  label,
  className,
  bold,
}: CeldaProps) {
  const listaId = useId();
  const style = { textAlign: align, fontWeight: bold ? 700 : undefined } as const;
  const comunes = { "aria-label": label ?? placeholder, className: "fmt-in", style };
  let control: ReactNode;
  if (opciones) {
    control = (
      <select {...comunes} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="" />
        {opciones.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  } else if (multilinea) {
    control = (
      <textarea
        {...comunes}
        rows={multilinea}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  } else {
    control = (
      <input
        {...comunes}
        type={type}
        inputMode={numero && !suma ? "decimal" : undefined}
        list={sugerencias ? listaId : undefined}
        value={value}
        placeholder={placeholder}
        onChange={(e) =>
          onChange(
            suma
              ? e.target.value.replace(/[^\d.,+\-\s]/g, "")
              : numero
                ? e.target.value.replace(/[^\d.,-]/g, "")
                : e.target.value,
          )
        }
      />
    );
  }
  return (
    <>
      {control}
      {sugerencias && (
        <datalist id={listaId}>
          {sugerencias.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      )}
      <span className={cn("fmt-out", multilinea && "fmt-out--block", className)} style={style}>
        {mostrar ?? value}
      </span>
    </>
  );
}

/** Línea de firma o dato: valor sobre la raya y texto debajo (como en los Excel). */
export function LineaDato({
  value,
  onChange,
  pie,
  bold,
  type,
  mostrar,
}: {
  value: string;
  onChange: (v: string) => void;
  pie: string;
  bold?: boolean;
  type?: "text" | "date";
  mostrar?: ReactNode;
}) {
  return (
    <div className="fmt-firma">
      <div className="fmt-firma__v">
        <Celda value={value} onChange={onChange} align="center" bold={bold} type={type} label={pie} mostrar={mostrar} />
      </div>
      <div className="fmt-firma__pie">{pie}</div>
    </div>
  );
}

/** "Etiqueta: ______" en una sola línea. */
export function Raya({
  label,
  value,
  onChange,
  type,
  sugerencias,
  mostrar,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: "text" | "time" | "date";
  sugerencias?: readonly string[];
  mostrar?: ReactNode;
}) {
  return (
    <div className="fmt-raya">
      <span>{label}</span>
      <span className="fmt-raya__v">
        <Celda value={value} onChange={onChange} label={label} type={type} align="center" sugerencias={sugerencias} mostrar={mostrar} />
      </span>
    </div>
  );
}

/** Actualiza un campo de una fila de una lista sin mutar. */
export function editarFila<T extends object>(lista: T[], i: number, campo: keyof T, valor: T[keyof T]): T[] {
  return lista.map((f, j) => (j === i ? { ...f, [campo]: valor } : f));
}

/** Botones de agregar/quitar filas; no aparecen al imprimir. */
export function ControlFilas({ onAgregar, onQuitar, puedeQuitar }: { onAgregar: () => void; onQuitar: () => void; puedeQuitar: boolean }) {
  return (
    <div className="fmt-noprint mt-1 flex gap-2">
      <button type="button" className="fmt-btn" onClick={onAgregar}>
        + Agregar fila
      </button>
      {puedeQuitar && (
        <button type="button" className="fmt-btn" onClick={onQuitar}>
          − Quitar última fila
        </button>
      )}
    </div>
  );
}

/** Membrete de las notas, igual al del Word de notas de morosidad (FORMATO DE NOTAS MOROSAS.docx). */
export function MembreteNota() {
  return (
    <div className="fmt-membrete">
      <img src={logoMembrete} alt="Cooperativa GBD" />
      <div className="fmt-membrete__centro">
        <div className="fmt-membrete__coop">COOPERATIVA DE SERVICIOS INTEGRALES</div>
        <div className="fmt-membrete__nombre">GLADYS B. DE DUCASA, R.L.</div>
        <div className="fmt-membrete__seccion">SECCIÓN LÍNEA BLANCA</div>
        <div className="fmt-membrete__dir">Av. Moisés Espino, Las Tablas, Provincia de Los Santos, República de Panamá</div>
        <div className="fmt-membrete__dir">www.coopgbd.com</div>
      </div>
      <div className="fmt-membrete__suc">
        <b>Sucursal Las Tablas</b>
        <span>Whatsapp: 6784-1941</span>
        <b>Sucursal Tonosí</b>
        <span>Whatsapp: 6871-1242</span>
      </div>
    </div>
  );
}

/** Imágenes anexas de un formato: se guardan con el documento y se imprimen en hojas aparte. */
export function AnexosDe({ clave, titulo = "Anexos" }: { clave: string; titulo?: string }) {
  const [anexos, setAnexos] = useAnexosRegistrables(clave);
  return <AnexosImagenes titulo={titulo} item="anexo" imagenes={anexos} onChange={setAnexos} />;
}

/** Encabezado institucional de los formatos (logo, cooperativa, sección y título). */
export function Encabezado({ seccion, titulo, children }: { seccion?: string; titulo: ReactNode; children?: ReactNode }) {
  return (
    <div className="fmt-head">
      <img src={logo} alt="Cooperativa GBD" />
      <div className="fmt-head__txt">
        <div className="fmt-head__coop">COOPERATIVA DE SERVICIOS INTEGRALES GLADYS B. DE DUCASA, R.L.</div>
        {seccion && <div className="fmt-head__sec">{seccion}</div>}
        <div className="fmt-head__tit">{titulo}</div>
        {children}
      </div>
    </div>
  );
}

export type ImagenAnexa = { id: string; src: string; nota: string };

/** Reduce la foto (máx. 1600 px, JPEG) para que imprima nítida sin llenar la memoria del teléfono. */
async function comprimirImagen(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const escala = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * escala));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * escala));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No se pudo leer la imagen");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Archivos de imagen dentro de un portapapeles o arrastre. */
function imagenesDe(data: DataTransfer | null): File[] {
  if (!data) return [];
  const desdeItems = Array.from(data.items ?? [])
    .filter((it) => it.kind === "file" && it.type.startsWith("image/"))
    .map((it) => it.getAsFile())
    .filter((f): f is File => !!f);
  if (desdeItems.length) return desdeItems;
  return Array.from(data.files ?? []).filter((f) => f.type.startsWith("image/"));
}

/**
 * Fotos de comprobantes anexas al formato; se imprimen y descargan con la hoja.
 * Se pueden anexar eligiendo archivos, pegando (Ctrl+V o "Pegar" en el celular) o arrastrando.
 */
export function AnexosImagenes({
  titulo = "Anexos: comprobantes",
  item = "comprobante",
  imagenes,
  onChange,
}: {
  titulo?: string;
  /** Cómo se llama cada imagen: "comprobante" en los arqueos, "anexo" en notas y solicitudes. */
  item?: "comprobante" | "anexo";
  imagenes: ImagenAnexa[];
  onChange: (imgs: ImagenAnexa[]) => void;
}) {
  const esComprobante = item === "comprobante";
  const Item = esComprobante ? "Comprobante" : "Anexo";
  const inputRef = useRef<HTMLInputElement>(null);
  const pegarRef = useRef<HTMLDivElement>(null);
  const [cargando, setCargando] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  // Siempre la lista más reciente, para pegados seguidos.
  const actuales = useRef(imagenes);
  actuales.current = imagenes;

  async function agregar(files: File[] | FileList | null) {
    const lista = Array.from(files ?? []);
    if (!lista.length) return;
    setCargando(true);
    const nuevas: ImagenAnexa[] = [];
    for (const f of lista) {
      if (!f.type.startsWith("image/")) {
        toast.error(`${f.name || "El archivo"} no es una imagen`);
        continue;
      }
      try {
        nuevas.push({ id: crypto.randomUUID(), src: await comprimirImagen(f), nota: "" });
      } catch {
        toast.error(`No se pudo leer ${f.name || "la imagen"}`);
      }
    }
    if (nuevas.length) {
      onChange([...actuales.current, ...nuevas]);
      toast.success(nuevas.length === 1 ? `${Item} anexado` : `${nuevas.length} ${item}s anexados`);
    }
    setCargando(false);
    if (inputRef.current) inputRef.current.value = "";
  }
  const agregarRef = useRef(agregar);
  agregarRef.current = agregar;

  // Ctrl+V en cualquier parte del formato anexa las imágenes copiadas (p. ej. desde WhatsApp Web).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      const files = imagenesDe(e.clipboardData);
      if (!files.length) return;
      e.preventDefault();
      void agregarRef.current(files);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  /** Botón "Pegar imagen": lee el portapapeles (pide permiso la primera vez). */
  async function pegarDesdeBoton() {
    if (!navigator.clipboard?.read) {
      pegarRef.current?.focus();
      toast.info("Mantén presionado el recuadro punteado y elige \"Pegar\".");
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const tipo = item.types.find((t) => t.startsWith("image/"));
        if (tipo) {
          const blob = await item.getType(tipo);
          files.push(new File([blob], `comprobante.${tipo.split("/")[1] || "png"}`, { type: tipo }));
        }
      }
      if (files.length) await agregar(files);
      else toast.error("No hay una imagen copiada. En WhatsApp abre la foto, cópiala y vuelve a intentar.");
    } catch {
      pegarRef.current?.focus();
      toast.info("Mantén presionado el recuadro punteado y elige \"Pegar\".");
    }
  }

  /** Algunos teléfonos insertan la imagen pegada como <img> sin pasar el archivo: se recupera de ahí. */
  async function recogerPegado() {
    const box = pegarRef.current;
    if (!box) return;
    const srcs = Array.from(box.querySelectorAll("img"))
      .map((img) => img.src)
      .filter((src) => src.startsWith("data:") || src.startsWith("blob:"));
    box.innerHTML = "";
    const files: File[] = [];
    for (const src of srcs) {
      try {
        const blob = await (await fetch(src)).blob();
        if (blob.type.startsWith("image/")) files.push(new File([blob], "comprobante", { type: blob.type }));
      } catch {
        /* imagen no legible */
      }
    }
    if (files.length) await agregar(files);
  }

  return (
    <div
      className={cn("fmt-anexos", imagenes.length === 0 && "fmt-anexos--vacio", arrastrando && "fmt-anexos--arrastre")}
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes("Files")) {
          e.preventDefault();
          setArrastrando(true);
        }
      }}
      onDragLeave={() => setArrastrando(false)}
      onDrop={(e) => {
        const files = imagenesDe(e.dataTransfer);
        setArrastrando(false);
        if (!files.length) return;
        e.preventDefault();
        void agregar(files);
      }}
    >
      {paginasComprobantes(imagenes).map((pagina, numeroPagina) => (
      <section key={pagina[0]?.id} className="fmt-anexos__pagina" aria-label={`Página de comprobantes ${numeroPagina + 1}`}>
      <div className="fmt-anexos__tit">{titulo} · {numeroPagina + 1}/{Math.ceil(imagenes.length / 6)}</div>
      <div className={cn("fmt-anexos__grid", `fmt-anexos__grid--filas-${Math.ceil(pagina.length / 3)}`, pagina.length === 1 && "fmt-anexos__grid--uno", pagina.length === 2 && "fmt-anexos__grid--dos")}>
        {pagina.map((img, indice) => {
          const i = numeroPagina * 6 + indice;
          return (
          <figure key={img.id} className="fmt-anexo">
            <img src={img.src} alt={img.nota || `${Item} ${i + 1}`} />
            <figcaption>
              <Celda
                value={img.nota}
                onChange={(v) => onChange(imagenes.map((x) => (x.id === img.id ? { ...x, nota: v } : x)))}
                placeholder={esComprobante ? "Detalle (ej. Yappy B/. 25.00)" : "Descripción (opcional)"}
                label={`Detalle del ${item} ${i + 1}`}
                align="center"
                mostrar={img.nota || `${Item} ${i + 1}`}
              />
            </figcaption>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="fmt-noprint fmt-anexo__quitar"
              aria-label={`Quitar ${item} ${i + 1}`}
              onClick={() => onChange(imagenes.filter((x) => x.id !== img.id))}
            >
              <X className="h-4 w-4" />
            </Button>
          </figure>
          );
        })}
      </div>
      </section>
      ))}
      <div className="fmt-noprint mt-2 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => void agregar(e.target.files)}
          />
          <button type="button" className="fmt-btn inline-flex items-center gap-1" onClick={() => inputRef.current?.click()} disabled={cargando}>
            {cargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
            {esComprobante ? "Anexar fotos de comprobantes" : "Anexar imágenes"}
          </button>
          <button type="button" className="fmt-btn inline-flex items-center gap-1" onClick={() => void pegarDesdeBoton()} disabled={cargando}>
            <ClipboardPaste className="h-4 w-4" />
            Pegar imagen copiada
          </button>
        </div>
        <div
          ref={pegarRef}
          role="textbox"
          aria-label="Pegar aquí la imagen copiada de WhatsApp"
          contentEditable
          suppressContentEditableWarning
          className="fmt-pegar"
          data-placeholder="Pega aquí las capturas copiadas de WhatsApp: Ctrl+V en la computadora, o mantén presionado este recuadro y elige «Pegar» en el celular. También puedes arrastrar las fotos."
          onPaste={(e) => {
            const files = imagenesDe(e.clipboardData);
            if (files.length) {
              e.preventDefault();
              void agregar(files);
              return;
            }
            // Sin archivo: espera a que el navegador inserte la imagen y la recupera.
            setTimeout(() => void recogerPegado(), 0);
          }}
          onInput={() => void recogerPegado()}
          onKeyDown={(e) => {
            // Solo sirve para pegar: no se escribe texto aquí.
            const pegar = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v";
            if (!pegar && e.key.length === 1) e.preventDefault();
          }}
        />
        <p className="text-xs text-muted-foreground">
          {esComprobante ? "Capturas de WhatsApp (Yappy, ACH, BAC…). " : "Fotos o capturas que acompañan el documento; se imprimen en hojas aparte, seis por página. "}
          Las fotos se guardan con el documento al imprimir o descargar.
        </p>
      </div>
    </div>
  );
}

/** Campo editable sobre una raya dentro de un párrafo ("Yo, ______, cedulado nº ____"). */
export function EnLinea({ ancho, ...props }: CeldaProps & { ancho: number | string }) {
  return (
    <span className="fmt-linea" style={{ width: ancho }}>
      <Celda align="center" {...props} />
    </span>
  );
}
