import { describe, expect, it } from "vitest";
import { leerCotizacionDeHash, leerPedidoDeHash, validarPedidoExterno, MAX_LINEAS_PEDIDO } from "../src/lib/pedido-externo";
import { agregarArticulosACotizacion, cotizacionTieneArticulos } from "../src/lib/lista-proveedores-producto";
import { calcularProducto, nuevoProducto } from "../src/lib/pricing-gbd";
import { agregarArticulosAPedido, lineaPedidoVacia, pedidoTieneArticulos } from "../src/lib/formatos";
import { leerArticulosCopiados } from "../src/lib/lista-proveedores";

const art = { modelo: "AB-857463IN1(B)", descripcion: 'ABANICO 18" (3 EN 1) PEDESTAL', precio: 23, proveedor: "Premier", cantidad: 2 };
const hash = (j: unknown) => `#pedido=${encodeURIComponent(JSON.stringify(j))}`;

describe("pedido que llega desde la lista de precios (#pedido=)", () => {
  it("lee modelo, descripción, precio, proveedor y cantidad", () => {
    expect(leerPedidoDeHash(hash([art]))).toEqual([art]);
  });
  it("sin pedido en la dirección no hay nada que recibir", () => {
    expect(leerPedidoDeHash("")).toBeNull();
    expect(leerPedidoDeHash("#otra=1")).toBeNull();
  });
  it("la cantidad es 1 cuando no viene", () => {
    expect(validarPedidoExterno([{ modelo: "X1", descripcion: "", precio: 5 }])).toEqual([{ modelo: "X1", descripcion: "", precio: 5, cantidad: 1 }]);
  });
  it(`acepta ${MAX_LINEAS_PEDIDO} líneas y rechaza más`, () => {
    expect(validarPedidoExterno(Array.from({ length: MAX_LINEAS_PEDIDO }, () => art))).toHaveLength(MAX_LINEAS_PEDIDO);
    expect(validarPedidoExterno(Array.from({ length: MAX_LINEAS_PEDIDO + 1 }, () => art))).toBeNull();
  });
  it("rechaza números negativos, cantidad cero, textos largos y datos mal formados", () => {
    expect(validarPedidoExterno([{ ...art, precio: -1 }])).toBeNull();
    expect(validarPedidoExterno([{ ...art, cantidad: 0 }])).toBeNull();
    expect(validarPedidoExterno([{ ...art, cantidad: -3 }])).toBeNull();
    expect(validarPedidoExterno([{ ...art, precio: "23" }])).toBeNull();
    expect(validarPedidoExterno([{ ...art, descripcion: "x".repeat(301) }])).toBeNull();
    expect(validarPedidoExterno([{ ...art, modelo: "x".repeat(61) }])).toBeNull();
    expect(validarPedidoExterno([{ modelo: "", descripcion: "", precio: 5 }])).toBeNull();
    expect(validarPedidoExterno([])).toBeNull();
    expect(validarPedidoExterno({ modelo: "X" })).toBeNull();
    expect(leerPedidoDeHash("#pedido=%7Bno-json")).toBe("invalido");
    expect(leerPedidoDeHash("#pedido=%E0%A4%A")).toBe("invalido");
  });
  it("llena el pedido con la cantidad recibida", () => {
    const r = agregarArticulosAPedido([lineaPedidoVacia()], [art]);
    expect(r[0]).toMatchObject({ cantidad: "2", modelo: "AB-857463IN1(B)", descripcion: 'ABANICO 18" (3 EN 1) PEDESTAL', precio: "23.00" });
    expect(pedidoTieneArticulos(r)).toBe(true);
    expect(pedidoTieneArticulos([lineaPedidoVacia()])).toBe(false);
  });
});

describe("«Pegar artículo copiado» con JSON", () => {
  it("respeta la cantidad cuando viene y usa 1 cuando no", () => {
    const arts = leerArticulosCopiados(JSON.stringify([art, { modelo: "RT38", descripcion: "Refrigeradora", precio: 600 }]));
    expect(arts[0]).toMatchObject({ modelo: "AB-857463IN1(B)", precio: 23, cantidad: 2 });
    expect(arts[1]?.cantidad).toBeUndefined();
    const r = agregarArticulosAPedido([lineaPedidoVacia()], arts);
    expect(r.map((l) => l.cantidad)).toEqual(["2", "1"]);
  });
});

describe("cotización que llega desde la lista de precios (#cotizacion=)", () => {
  const h = (j: unknown) => `#cotizacion=${encodeURIComponent(JSON.stringify(j))}`;
  it("se lee con las mismas reglas que el pedido y no se confunde con él", () => {
    expect(leerCotizacionDeHash(h([art]))).toEqual([art]);
    expect(leerCotizacionDeHash(hash([art]))).toBeNull();
    expect(leerPedidoDeHash(h([art]))).toBeNull();
    expect(leerCotizacionDeHash(h([{ ...art, cantidad: 0 }]))).toBe("invalido");
    expect(leerCotizacionDeHash(h(Array.from({ length: MAX_LINEAS_PEDIDO + 1 }, () => art)))).toBe("invalido");
  });
  it("el precio va a «Precio proveedor», con modelo, descripción y cantidad", () => {
    const vacia = [nuevoProducto()];
    expect(cotizacionTieneArticulos(vacia)).toBe(false);
    const r = agregarArticulosACotizacion(vacia, [art, { modelo: "RT38", descripcion: "Refrigeradora", precio: 600 }]);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ referencia: "AB-857463IN1(B)", nombre: 'ABANICO 18" (3 EN 1) PEDESTAL', precioProveedor: "23", precioEtiqueta: "", cantidad: "2" });
    expect(r[1]?.cantidad).toBe("1");
    expect(cotizacionTieneArticulos(r)).toBe(true);
    // El precio de venta se calcula como siempre a partir del costo de proveedor.
    expect(calcularProducto(r[0]!).precioContado).toBe(calcularProducto({ ...nuevoProducto(), precioProveedor: "23" }).precioContado);
  });
  it("agregar a una cotización empezada conserva lo que ya tenía", () => {
    const previa = agregarArticulosACotizacion([nuevoProducto()], [{ modelo: "WT19", descripcion: "Lavadora", precio: 350.5 }]);
    expect(agregarArticulosACotizacion(previa, [art]).map((p) => p.referencia)).toEqual(["WT19", "AB-857463IN1(B)"]);
  });
});
