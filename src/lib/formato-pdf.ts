/** Captures the completed form and paginates at table-row boundaries. Browser-only. */
export async function generarFormatoPdf(elemento: HTMLElement): Promise<Blob> {
  elemento.classList.add("fmt-exporting");
  try {
    await document.fonts.ready;
    await Promise.all(Array.from(elemento.querySelectorAll("img")).map((img) => img.decode().catch(() => undefined)));
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import("html2canvas-pro"),
      import("jspdf"),
    ]);
    const fondo = getComputedStyle(elemento).backgroundColor;
    const canvas = await html2canvas(elemento, {
      scale: Math.max(1, Math.min(3, Math.sqrt(16_000_000 / Math.max(1, elemento.scrollWidth * elemento.scrollHeight)))),
      backgroundColor: fondo,
      logging: false,
    });
    const pdf = new jsPDF({ unit: "mm", format: "letter" });
    const margen = 10;
    const ancho = pdf.internal.pageSize.getWidth() - margen * 2;
    const alto = pdf.internal.pageSize.getHeight() - margen * 2;
    const maximo = Math.floor(alto * canvas.width / ancho);
    const rect = elemento.getBoundingClientRect();
    const escala = canvas.height / elemento.scrollHeight;
    const filas = Array.from(elemento.querySelectorAll("tr, .fmt-firmas")).map((fila) => {
      const r = fila.getBoundingClientRect();
      return { inicio: Math.floor((r.top - rect.top) * escala), fin: Math.ceil((r.bottom - rect.top) * escala) };
    });
    let inicio = 0;
    while (inicio < canvas.height) {
      let fin = Math.min(canvas.height, inicio + maximo);
      const cortada = filas.find((fila) => fila.inicio < fin && fila.fin > fin && fila.inicio > inicio);
      if (cortada) fin = cortada.inicio;
      const pagina = document.createElement("canvas");
      pagina.width = canvas.width;
      pagina.height = fin - inicio;
      const ctx = pagina.getContext("2d");
      if (!ctx) throw new Error("No se pudo preparar el PDF");
      ctx.drawImage(canvas, 0, inicio, canvas.width, pagina.height, 0, 0, canvas.width, pagina.height);
      if (inicio > 0) pdf.addPage();
      pdf.addImage(pagina.toDataURL("image/png"), "PNG", margen, margen, ancho, pagina.height * ancho / canvas.width);
      inicio = fin;
    }
    return pdf.output("blob");
  } finally {
    elemento.classList.remove("fmt-exporting");
  }
}

/** Called synchronously by the final download click to retain mobile user activation. */
export async function entregarFormatoPdf(blob: Blob, nombre: string) {
  const file = new File([blob], nombre, { type: "application/pdf" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: nombre });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nombre;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}