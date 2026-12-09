import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { admin, requireAdminSesion, verifySesion, type Sesion } from "./garantias.server";
import { generarNumeroTarea, nombresColaboradores } from "./tareas.server";
import {
  ACCION_DOCUMENTO_LABEL,
  MAX_CONTENIDO_DOCUMENTO,
  accionDocumentoSchema,
  documentoIdSchema,
  estadoTrasAccion,
  hoyPanama,
  listarRegistroSchema,
  puedeResolverDocumentos,
  puedeSolicitarAnulacion,
  registrarEmisionSchema,
  resolverSolicitudDocumentoSchema,
  veTodoElRegistro,
  type AccionDocumento,
} from "./formatos-registro";
import { requireEscritura } from "./garantias.server";
import {
  actualizarNotaSchema,
  destinatarioNota,
  NOTAS,
  esNota,
  listarNotasSchema,
  numeraNota,
  siguienteNumeroNota,
  type NotaFila,
} from "./notas-registro";

const COLUMNAS_LISTA =
  "id,numero,formato,clave,titulo,fecha,emitido_por,estado,impresiones,resuelto_en,resuelto_por,motivo_resolucion,created_at,updated_at";


async function documentoVisible(sb: any, s: Sesion, id: string, columnas = "*") {
  const { data, error } = await sb.from("formato_documentos").select(columnas).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Documento no encontrado");
  if (!veTodoElRegistro(s.rol) && data.emitido_por !== s.cid) throw new Error("Documento no encontrado");
  if (data.estado === "eliminado" && !puedeResolverDocumentos(s.rol)) throw new Error("Documento no encontrado");
  return data;
}

/** Registra un documento al imprimirlo o descargarlo (o cuenta una reimpresión). */
export const registrarEmision = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => registrarEmisionSchema.parse(d))
  .handler(async ({ data }) => {
    const s = await verifySesion(data.token);
    const sb = await admin();
    const contenido = JSON.stringify(data.datos ?? {});
    if (contenido.length > MAX_CONTENIDO_DOCUMENTO) {
      throw new Error("El documento es demasiado grande para guardarlo; quita algunas fotos anexas.");
    }
    const hoy = hoyPanama();

    if (data.id && data.accion !== "crear") {
      const doc = await documentoVisible(sb, s, data.id, "id,numero,estado,emitido_por,fecha,impresiones,nota_numero");
      if (doc.estado !== "vigente") throw new Error("Este documento está anulado; no se puede volver a emitir.");
      const propio = doc.emitido_por === s.cid && doc.fecha === hoy;
      if (data.accion === "reimprimir" || propio) {
        const patch: Record<string, unknown> = { impresiones: (doc.impresiones ?? 1) + 1 };
        if (data.accion === "actualizar") patch.datos = data.datos ?? {};
        const { error } = await sb.from("formato_documentos").update(patch).eq("id", doc.id);
        if (error) throw new Error(error.message);
        return { id: doc.id as string, numero: doc.numero as string, nota: (doc.nota_numero ?? null) as number | null, nuevo: false };
      }
      // Un documento de otro día u otra persona no se modifica: se emite uno nuevo.
    }

    // Las notas llevan además su propia secuencia, que no se repite.
    // Las anteriores al inicio de la secuencia se guardan solo con su fecha.
    const nota = esNota(data.formato);
    const numerada = nota && numeraNota(hoy);
    let choques = 0;
    for (let intento = 0; intento < 6; intento++) {
      const { data: numero, error: e1 } = await sb.rpc("next_numero_documento", { _fecha: hoy });
      if (e1) throw new Error(e1.message);
      const sufijo = choques ? `-${choques}` : "";
      let extra: Record<string, unknown> = {};
      if (numerada) {
        const { data: ult, error: e2 } = await sb
          .from("formato_documentos")
          .select("nota_numero")
          .not("nota_numero", "is", null)
          .order("nota_numero", { ascending: false })
          .limit(1);
        if (e2) throw new Error(e2.message);
        extra = { nota_numero: siguienteNumeroNota(ult?.[0]?.nota_numero) };
      }
      if (nota) extra["nota_destinatario"] = destinatarioNota(data.formato, (data.datos as any)?.borrador);
      const { data: fila, error } = await sb
        .from("formato_documentos")
        .insert({
          numero: `${numero}${sufijo}`,
          formato: data.formato,
          clave: data.clave,
          titulo: data.titulo,
          fecha: hoy,
          datos: data.datos ?? {},
          emitido_por: s.cid,
          ...extra,
        })
        .select("id,numero,nota_numero")
        .single();
      if (!error) {
        return { id: fila.id as string, numero: fila.numero as string, nota: (fila.nota_numero ?? null) as number | null, nuevo: true };
      }
      if (error.code !== "23505") throw new Error(error.message);
      // Otra persona tomó el mismo número: se vuelve a intentar con el siguiente.
      if (!String(error.message).includes("nota_numero")) choques++;
    }
    throw new Error("No se pudo numerar el documento; intenta de nuevo.");
  });

/** Registro de notas enviadas en el rango de fechas, en el orden en que se emitieron. */
export const listarNotas = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => listarNotasSchema.parse(d))
  .handler(async ({ data }): Promise<NotaFila[]> => {
    await verifySesion(data.token);
    const sb = await admin();
    const { data: rows, error } = await sb
      .from("formato_documentos")
      .select(
        "id,numero,formato,fecha,estado,emitido_por,nota_numero,nota_destinatario,nota_fecha_entrega,nota_recibido_por,nota_fecha_recibo,created_at,fecha_nota:datos->borrador->>fecha,nombre:datos->borrador->>nombre,dest:datos->borrador->destinatario",
      )
      .in("formato", Object.keys(NOTAS))
      .neq("estado", "eliminado")
      .gte("fecha", data.desde)
      .lte("fecha", data.hasta)
      .order("fecha", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(2000);
    if (error) throw new Error(error.message);
    const nombres = await nombresColaboradores(sb);
    return (rows ?? []).map((r: any) => ({
      id: r.id,
      numero: r.numero,
      formato: r.formato,
      fecha: r.fecha,
      fecha_nota: typeof r.fecha_nota === "string" && r.fecha_nota ? r.fecha_nota : r.fecha,
      estado: r.estado,
      nota_numero: r.nota_numero ?? null,
      destinatario: r.nota_destinatario ?? destinatarioNota(r.formato, { nombre: r.nombre, destinatario: r.dest }),
      fecha_entrega: r.nota_fecha_entrega ?? "",
      confeccionada_por: r.emitido_por ? nombres.get(r.emitido_por) ?? "—" : "—",
      recibido_por: r.nota_recibido_por ?? "",
      fecha_recibo: r.nota_fecha_recibo ?? "",
    }));
  });

/** Anota la entrega y el recibo de una nota. */
export const actualizarNota = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => actualizarNotaSchema.parse(d))
  .handler(async ({ data }) => {
    await requireEscritura(data.token);
    const sb = await admin();
    const { data: filas, error } = await sb
      .from("formato_documentos")
      .update({
        nota_fecha_entrega: data.fecha_entrega || null,
        nota_recibido_por: data.recibido_por || null,
        nota_fecha_recibo: data.fecha_recibo || null,
      })
      .eq("id", data.id)
      .eq("estado", "vigente")
      .in("formato", Object.keys(NOTAS))
      .select("id");
    if (error) throw new Error(error.message);
    if (!filas?.length) throw new Error("La nota no existe o está anulada");
    return { ok: true };
  });

/** Registro diario: documentos emitidos en el rango de fechas, sin su contenido. */
export const listarRegistro = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => listarRegistroSchema.parse(d))
  .handler(async ({ data }) => {
    const s = await verifySesion(data.token);
    const sb = await admin();
    let q = sb
      .from("formato_documentos")
      .select(COLUMNAS_LISTA)
      .gte("fecha", data.desde)
      .lte("fecha", data.hasta)
      .order("fecha", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(500);
    if (!veTodoElRegistro(s.rol)) q = q.eq("emitido_por", s.cid);
    if (!(data.incluirEliminados && puedeResolverDocumentos(s.rol))) q = q.neq("estado", "eliminado");
    if (data.q) {
      const t = data.q.replace(/[%,()]/g, " ");
      q = q.or(`numero.ilike.%${t}%,titulo.ilike.%${t}%`);
    }
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    const ids = (rows ?? []).map((r: any) => r.id);
    const { data: sols } = ids.length
      ? await sb
          .from("formato_documento_solicitudes")
          .select("id,documento_id,accion,motivo,solicitado_por,solicitado_en")
          .in("documento_id", ids)
          .eq("estado", "pendiente")
      : { data: [] as any[] };
    const nombres = await nombresColaboradores(sb);
    const nombre = (id: string | null) => (id ? nombres.get(id) ?? "—" : "—");
    return (rows ?? []).map((r: any) => {
      const sol = (sols ?? []).find((x: any) => x.documento_id === r.id) ?? null;
      return {
        ...r,
        emitido_por_nombre: nombre(r.emitido_por),
        resuelto_por_nombre: r.resuelto_por ? nombre(r.resuelto_por) : null,
        solicitud: sol ? { ...sol, solicitado_por_nombre: nombre(sol.solicitado_por) } : null,
      };
    });
  });

/** Contenido completo de un documento para consultarlo o reimprimirlo. */
export const abrirDocumento = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => documentoIdSchema.parse(d))
  .handler(async ({ data }) => {
    const s = await verifySesion(data.token);
    const sb = await admin();
    const doc = await documentoVisible(sb, s, data.id);
    return doc as {
      id: string;
      numero: string;
      formato: string;
      clave: string;
      titulo: string;
      fecha: string;
      estado: "vigente" | "anulado" | "eliminado";
      nota_numero: number | null;
      datos: { borrador?: any; anexos?: { id: string; src: string; nota: string }[] } | null;
    };
  });

async function aplicarAccion(sb: any, docId: string, accion: AccionDocumento, adminId: string, motivo: string) {
  const { error } = await sb
    .from("formato_documentos")
    .update({
      estado: estadoTrasAccion(accion),
      resuelto_en: new Date().toISOString(),
      resuelto_por: adminId,
      motivo_resolucion: motivo,
    })
    .eq("id", docId);
  if (error) throw new Error(error.message);
}

/** Cierra la tarea del admin ligada a la solicitud. */
async function cerrarTareaSolicitud(sb: any, solicitudId: string, s: Sesion, etiqueta: string) {
  const ahora = new Date().toISOString();
  await sb
    .from("tareas")
    .update({
      estado: "finalizada",
      finalizada_responsable_en: ahora,
      cerrada_en: ahora,
      completada_en: hoyPanama(),
      completada_por: s.cid,
      resultado_cierre: etiqueta,
      nota_cierre: `${s.nombre}: ${etiqueta}`,
    })
    .eq("formato_solicitud_id", solicitudId)
    .neq("estado", "finalizada");
}

/**
 * Pide anular o eliminar un documento. El admin lo hace directamente;
 * los demás crean una solicitud que queda como tarea pendiente del admin.
 */
export const solicitarAccionDocumento = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => accionDocumentoSchema.parse(d))
  .handler(async ({ data }) => {
    const s = await verifySesion(data.token);
    const sb = await admin();
    const doc = await documentoVisible(sb, s, data.id, "id,numero,titulo,estado,emitido_por");
    if (doc.estado === "eliminado") throw new Error("El documento ya fue eliminado");
    if (doc.estado === "anulado" && data.accion === "anular") throw new Error("El documento ya está anulado");

    if (puedeResolverDocumentos(s.rol)) {
      await aplicarAccion(sb, doc.id, data.accion, s.cid, data.motivo);
      const { data: pendientes } = await sb
        .from("formato_documento_solicitudes")
        .select("id")
        .eq("documento_id", doc.id)
        .eq("estado", "pendiente");
      for (const p of pendientes ?? []) {
        await sb
          .from("formato_documento_solicitudes")
          .update({ estado: "aprobada", resuelto_por: s.cid, resuelto_en: new Date().toISOString(), nota_resolucion: data.motivo })
          .eq("id", p.id);
        await cerrarTareaSolicitud(sb, p.id, s, `${ACCION_DOCUMENTO_LABEL[data.accion]} aplicada`);
      }
      return { aplicado: true };
    }

    if (!puedeSolicitarAnulacion(s.rol)) throw new Error("La gerencia tiene acceso de solo lectura");
    const { data: sol, error } = await sb
      .from("formato_documento_solicitudes")
      .insert({ documento_id: doc.id, accion: data.accion, motivo: data.motivo, solicitado_por: s.cid })
      .select("id")
      .single();
    if (error) {
      if (error.code === "23505") throw new Error("Ya hay una solicitud pendiente para este documento");
      throw new Error(error.message);
    }
    const { data: admins } = await sb
      .from("colaboradores")
      .select("id")
      .eq("rol", "admin")
      .eq("activo", true)
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .limit(1);
    const numeroTarea = await generarNumeroTarea(sb, "tarea");
    const etiqueta = ACCION_DOCUMENTO_LABEL[data.accion as AccionDocumento];
    const { error: e2 } = await sb.from("tareas").insert({
      tipo: "tarea",
      origen: "documentos",
      numero_orden: numeroTarea,
      titulo: `${etiqueta} de ${doc.numero} · ${doc.titulo}`.slice(0, 200),
      descripcion: `Solicitado por ${s.nombre}. Motivo: ${data.motivo}`,
      asignado_a: admins?.[0]?.id ?? null,
      creado_por: s.cid,
      formato_solicitud_id: sol.id,
      fecha: hoyPanama(),
      estado: "pendiente",
    });
    if (e2) {
      await sb.from("formato_documento_solicitudes").delete().eq("id", sol.id);
      throw new Error(e2.message);
    }
    return { aplicado: false };
  });

/** Solicitudes de anulación o eliminación pendientes (solo admin). */
export const listarSolicitudesDocumentos = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => documentoIdSchema.pick({ token: true }).parse(d))
  .handler(async ({ data }) => {
    await requireAdminSesion(data.token);
    const sb = await admin();
    const { data: sols, error } = await sb
      .from("formato_documento_solicitudes")
      .select("*")
      .eq("estado", "pendiente")
      .order("solicitado_en", { ascending: true });
    if (error) throw new Error(error.message);
    const ids = (sols ?? []).map((x: any) => x.documento_id);
    const { data: docs } = ids.length
      ? await sb.from("formato_documentos").select(COLUMNAS_LISTA).in("id", ids)
      : { data: [] as any[] };
    const nombres = await nombresColaboradores(sb);
    return (sols ?? []).map((x: any) => {
      const doc = (docs ?? []).find((d: any) => d.id === x.documento_id) ?? null;
      return {
        ...x,
        solicitado_por_nombre: x.solicitado_por ? nombres.get(x.solicitado_por) ?? "—" : "—",
        documento: doc ? { ...doc, emitido_por_nombre: doc.emitido_por ? nombres.get(doc.emitido_por) ?? "—" : "—" } : null,
      };
    });
  });

/** El admin verifica y aprueba o rechaza la solicitud; la tarea queda cerrada. */
export const resolverSolicitudDocumento = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => resolverSolicitudDocumentoSchema.parse(d))
  .handler(async ({ data }) => {
    const s = await requireAdminSesion(data.token);
    const sb = await admin();
    const { data: sol, error } = await sb
      .from("formato_documento_solicitudes")
      .select("*")
      .eq("id", data.solicitud_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!sol || sol.estado !== "pendiente") throw new Error("La solicitud ya fue resuelta");
    const accion = sol.accion as AccionDocumento;
    if (data.aprobar) await aplicarAccion(sb, sol.documento_id, accion, s.cid, sol.motivo);
    const { error: e2 } = await sb
      .from("formato_documento_solicitudes")
      .update({
        estado: data.aprobar ? "aprobada" : "rechazada",
        resuelto_por: s.cid,
        resuelto_en: new Date().toISOString(),
        nota_resolucion: data.nota || null,
      })
      .eq("id", sol.id);
    if (e2) throw new Error(e2.message);
    await cerrarTareaSolicitud(
      sb,
      sol.id,
      s,
      `${ACCION_DOCUMENTO_LABEL[accion]} ${data.aprobar ? "aprobada" : "rechazada"}${data.nota ? ` · ${data.nota}` : ""}`,
    );
    return { ok: true };
  });

/** Traslados vigentes para el inventario consolidado por sucursal. */
export const listarTrasladosInventario = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    await verifySesion(data.token);
    const sb = await admin();
    const { data: rows, error } = await sb
      .from("formato_documentos")
      .select("numero,fecha,datos")
      .in("formato", ["traslado-linea-blanca", "traslado-progreso"])
      .eq("estado", "vigente")
      .order("fecha", { ascending: true })
      .limit(5000);
    if (error) throw new Error(error.message);
    return (rows ?? []).map((r: any) => {
      const b = r.datos?.borrador ?? {};
      return {
        numero: r.numero as string,
        fecha: r.fecha as string,
        origen: String(b.origen ?? ""),
        destino: String(b.destino ?? ""),
        lineas: (Array.isArray(b.lineas) ? b.lineas : []).map((l: any) => ({
          articulo: String(l?.articulo ?? ""),
          cantidad: String(l?.cantidad ?? ""),
          codigo: String(l?.codigo ?? ""),
          precio: String(l?.precio ?? ""),
        })),
      };
    });
  });

const existenciaSchema = z.object({
  sucursal: z.string().max(80), bodega: z.string().max(10), codigo: z.string().max(80),
  articulo: z.string().max(200), cantidad: z.number().finite(),
});
const ventaSchema = existenciaSchema.extend({ factura: z.string().max(30), cajero: z.string().max(40).optional() });

/** Guarda el inventario consolidado del sistema o un reporte de ventas leído del PDF. */
export const subirArchivoInventario = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .discriminatedUnion("tipo", [
        z.object({ token: z.string().min(1), tipo: z.literal("inventario"), archivo: z.string().max(200), filas: z.array(existenciaSchema).min(1).max(20000) }),
        z.object({ token: z.string().min(1), tipo: z.literal("ventas"), archivo: z.string().max(200), filas: z.array(ventaSchema).max(20000) }),
      ])
      .parse(d),
  )
  .handler(async ({ data }) => {
    const s = await verifySesion(data.token);
    const sb = await admin();
    const hoy = hoyPanama();
    const formato = data.tipo === "inventario" ? "inventario-sistema" : "reporte-ventas";
    const titulo = data.tipo === "inventario" ? "Inventario consolidado del sistema" : "Reporte de ventas";
    for (let intento = 0; intento < 4; intento++) {
      const { data: numero, error: e1 } = await sb.rpc("next_numero_documento", { _fecha: hoy });
      if (e1) throw new Error(e1.message);
      const { data: fila, error } = await sb
        .from("formato_documentos")
        .insert({
          numero: `${numero}${intento ? `-${intento}` : ""}`,
          formato,
          clave: formato,
          titulo: `${titulo} · ${data.archivo}`.slice(0, 200),
          fecha: hoy,
          datos: { archivo: data.archivo, filas: data.filas },
          emitido_por: s.cid,
        })
        .select("numero")
        .single();
      if (!error) return { numero: fila.numero as string };
      if (error.code !== "23505") throw new Error(error.message);
    }
    throw new Error("No se pudo guardar el archivo; inténtalo de nuevo.");
  });

/** Último inventario del sistema y los reportes de ventas subidos después de él. */
export const listarArchivosInventario = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    await verifySesion(data.token);
    const sb = await admin();
    const { data: inv, error } = await sb
      .from("formato_documentos")
      .select("numero,fecha,created_at,datos")
      .eq("formato", "inventario-sistema")
      .eq("estado", "vigente")
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) throw new Error(error.message);
    const base = inv?.[0] as any;
    let q = sb
      .from("formato_documentos")
      .select("numero,fecha,created_at,datos")
      .eq("formato", "reporte-ventas")
      .eq("estado", "vigente")
      .order("created_at", { ascending: true })
      .limit(1000);
    if (base) q = q.gt("created_at", base.created_at);
    const { data: ventas, error: e2 } = await q;
    if (e2) throw new Error(e2.message);
    const vistas = new Set<string>();
    const lineas: any[] = [];
    const reportes: { numero: string; fecha: string; archivo: string; lineas: number }[] = [];
    for (const r of (ventas ?? []) as any[]) {
      const filas = Array.isArray(r.datos?.filas) ? r.datos.filas : [];
      // Una factura que ya vino en un reporte anterior no se descuenta dos veces.
      const nuevas = filas.filter((l: any) => !vistas.has(String(l.factura)) || !l.factura);
      const facturas = new Set(nuevas.map((l: any) => String(l.factura)));
      facturas.forEach((f) => vistas.add(f as string));
      lineas.push(...nuevas);
      reportes.push({ numero: r.numero, fecha: r.fecha, archivo: String(r.datos?.archivo ?? ""), lineas: nuevas.length });
    }
    return {
      base: base
        ? { numero: base.numero as string, fecha: base.fecha as string, creado: base.created_at as string, archivo: String(base.datos?.archivo ?? ""), filas: (base.datos?.filas ?? []) as any[] }
        : null,
      ventas: lineas,
      reportes,
    };
  });
