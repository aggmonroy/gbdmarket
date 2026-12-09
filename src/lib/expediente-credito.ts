import { datosClienteInicial, declaracionInicial, type DatosCliente, type Declaracion } from "./formatos";

/**
 * Expediente de crédito: datos del cliente, APC, Ley 81 y declaración de ingresos en un solo
 * documento. Todo se llena desde la toma de datos del cliente (nombre, cédula, fecha, # cliente).
 */
export type SeccionExpediente = "cliente" | "apc" | "ley81" | "declaracion" | "direccion";

export const SECCIONES_EXPEDIENTE: { id: SeccionExpediente; titulo: string; pagina: number }[] = [
  { id: "cliente", titulo: "Datos del cliente", pagina: 1 },
  { id: "apc", titulo: "Autorización de APC", pagina: 2 },
  { id: "ley81", titulo: "Autorización de uso de datos (Ley 81)", pagina: 2 },
  { id: "declaracion", titulo: "Declaración de ingresos", pagina: 3 },
  { id: "direccion", titulo: "Autorización de uso de dirección", pagina: 4 },
];

/** Propietario de la vivienda y dirección que autoriza usar; la persona autorizada es el cliente. */
export type PropietarioDireccion = { propNombre: string; propCedula: string; propTelefono: string; direccion: string };

export type AutorizacionDireccion = PropietarioDireccion & { fecha: string; autNombre: string; autCedula: string; autTelefono: string };

export type Expediente = {
  cliente: DatosCliente;
  direccion: PropietarioDireccion;
  declaracion: Declaracion;
  lugar: string;
  incluir: Record<SeccionExpediente, boolean>;
};

export function expedienteInicial(): Expediente {
  return {
    cliente: datosClienteInicial(),
    declaracion: declaracionInicial(),
    direccion: { propNombre: "", propCedula: "", propTelefono: "", direccion: "" },
    lugar: "Las Tablas",
    // La autorización de dirección solo aplica cuando el cliente vive en casa de otra persona: se marca cuando hace falta.
    incluir: { cliente: true, apc: true, ley81: true, declaracion: true, direccion: false },
  };
}

/** Páginas a imprimir: los datos del cliente (con la foto de la cédula) van en la primera; la APC y la Ley 81 comparten la segunda; cada otra va en su propia hoja. */
export function paginasExpediente(incluir: Record<SeccionExpediente, boolean>): SeccionExpediente[][] {
  const paginas = new Map<number, SeccionExpediente[]>();
  for (const s of SECCIONES_EXPEDIENTE) {
    if (!incluir[s.id]) continue;
    paginas.set(s.pagina, [...(paginas.get(s.pagina) ?? []), s.id]);
  }
  return [...paginas.values()];
}

export const direccionCliente = (c: DatosCliente) =>
  [c.barriada, c.comunidad, c.corregimiento, c.distrito, c.provincia].map((x) => x.trim()).filter(Boolean).join(", ");

export const numeroDeCliente = (c: DatosCliente) => c.numeroCliente || c.numeroAsociado;

export const vistaApc = (e: Expediente) => ({ nombre: e.cliente.nombre, cedula: e.cliente.cedula });

export const vistaLey81 = (e: Expediente) => ({
  lugar: e.lugar,
  fecha: e.cliente.fecha,
  nombre: e.cliente.nombre,
  cedula: e.cliente.cedula,
});

export const vistaDeclaracion = (e: Expediente): Declaracion => ({
  ...e.declaracion,
  fecha: e.cliente.fecha,
  nombre: e.cliente.nombre,
  cedula: e.cliente.cedula,
  numeroCliente: numeroDeCliente(e.cliente),
  direccion: e.declaracion.direccion || direccionCliente(e.cliente),
});

/** Autorización de dirección: el cliente es la persona autorizada y la dirección sale de sus datos. */
export const vistaDireccion = (e: Expediente): AutorizacionDireccion => ({
  ...e.direccion,
  direccion: e.direccion.direccion || direccionCliente(e.cliente),
  fecha: e.cliente.fecha,
  autNombre: e.cliente.nombre,
  autCedula: e.cliente.cedula,
  autTelefono: e.cliente.telefono,
});

/** Lo escrito en la autorización vuelve a los datos del cliente; lo del propietario se queda en la autorización. */
export function aplicarDireccion(e: Expediente, n: AutorizacionDireccion): Expediente {
  const y = aplicarComunes(e, { nombre: n.autNombre, cedula: n.autCedula, fecha: n.fecha });
  return {
    ...y,
    cliente: { ...y.cliente, telefono: n.autTelefono },
    direccion: {
      propNombre: n.propNombre,
      propCedula: n.propCedula,
      propTelefono: n.propTelefono,
      direccion: n.direccion === direccionCliente(e.cliente) ? "" : n.direccion,
    },
  };
}

/** Lo escrito en cualquier documento vuelve a la toma de datos del cliente. */
export function aplicarComunes(
  e: Expediente,
  v: Partial<{ nombre: string; cedula: string; fecha: string; numeroCliente: string; lugar: string }>,
): Expediente {
  const cliente = { ...e.cliente };
  if (v.nombre !== undefined) cliente.nombre = v.nombre;
  if (v.cedula !== undefined) cliente.cedula = v.cedula;
  if (v.fecha !== undefined) cliente.fecha = v.fecha;
  if (v.numeroCliente !== undefined && v.numeroCliente !== numeroDeCliente(e.cliente)) cliente.numeroCliente = v.numeroCliente;
  return { ...e, cliente, lugar: v.lugar ?? e.lugar };
}
