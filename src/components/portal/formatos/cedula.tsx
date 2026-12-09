import { useEffect, useRef, useState } from "react";
import { Camera, ClipboardPaste, ImagePlus, RotateCw, X } from "lucide-react";
import { toast } from "sonner";
import { CEDULA_CM, ajusteCedula, bordeCedula, cedulaDePie } from "@/lib/formatos-nuevos";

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
export function FotoCedula({ foto, onChange }: { foto: string; onChange: (f: string) => void }) {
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
  const fotoRef = useRef(foto);
  fotoRef.current = foto;

  // Ctrl+V en cualquier parte del formato pone la foto copiada (p. ej. desde WhatsApp Web).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      // Con la foto ya puesta, lo pegado se deja pasar (p. ej. a las imágenes anexas).
      if (fotoRef.current) return;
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

