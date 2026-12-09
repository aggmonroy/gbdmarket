import { describe, expect, it } from "vitest";
import { esSoloEnlace, leerArticulosCopiados, leerFicha, leerPrecio } from "../src/lib/lista-proveedores";

describe("artículo copiado de la lista de precios de proveedores", () => {
  it("lee precios con B/., $ y miles", () => {
    expect(leerPrecio("B/. 1,250.50")).toBe(1250.5);
    expect(leerPrecio("$399.99")).toBe(399.99);
  });

  it("líneas con etiquetas: modelo, descripción y precio", () => {
    expect(leerArticulosCopiados("Modelo: WT19DSB\nDescripción: Lavadora LG 19 kg carga superior\nPrecio: $489.00")).toEqual([
      { modelo: "WT19DSB", descripcion: "Lavadora LG 19 kg carga superior", precio: 489 },
    ]);
  });

  it("fila de tabla copiada con tabuladores", () => {
    expect(leerArticulosCopiados("RT38K5930SL\tRefrigeradora Samsung 13 pies inverter\tB/. 725.00")).toEqual([
      { modelo: "RT38K5930SL", descripcion: "Refrigeradora Samsung 13 pies inverter", precio: 725 },
    ]);
  });

  it("texto con guiones: modelo - descripción - precio", () => {
    expect(leerArticulosCopiados("MS-1102 - Microondas Mabe 1.1 pies - $95.50")).toEqual([
      { modelo: "MS-1102", descripcion: "Microondas Mabe 1.1 pies", precio: 95.5 },
    ]);
  });

  it("JSON con varios artículos", () => {
    expect(
      leerArticulosCopiados('[{"modelo":"A1","descripcion":"Estufa 4 hornillas","precio":210},{"model":"B22","name":"Abanico","price":"$35"}]'),
    ).toEqual([
      { modelo: "A1", descripcion: "Estufa 4 hornillas", precio: 210 },
      { modelo: "B22", descripcion: "Abanico", precio: 35 },
    ]);
  });

  it("tabla con encabezado ubica las columnas por nombre", () => {
    expect(leerArticulosCopiados("Código\tArtículo\tCosto\nX9\tSilla plástica\t12.50")).toEqual([
      { modelo: "X9", descripcion: "Silla plástica", precio: 12.5 },
    ]);
  });

  it("texto sin precio no agrega nada", () => {
    expect(leerArticulosCopiados("Hola, ¿cómo estás?")).toEqual([]);
  });

  it("«Copiar enlace» no agrega un artículo y se distingue de «Copiar ficha»", () => {
    const enlace = "https://claude.ai/artifact/MTi9cm8qKR35HAj3MjkMhQ";
    expect(esSoloEnlace(enlace)).toBe(true);
    expect(leerArticulosCopiados(enlace)).toEqual([]);
    expect(esSoloEnlace("Modelo: WT19DSB\nDescripción: Lavadora LG 19 kg\nPrecio: $489.00")).toBe(false);
  });
});

import { articuloAProducto, esProductoVacio } from "../src/lib/lista-proveedores-producto";
import { nuevoProducto } from "../src/lib/pricing-gbd";

describe("artículo copiado → producto de la cotización", () => {
  it("llena modelo, descripción y precio de proveedor", () => {
    const p = articuloAProducto({ modelo: "RT38K5930SL", descripcion: "Refrigeradora Samsung 13 pies", precio: 725 });
    expect(p.referencia).toBe("RT38K5930SL");
    expect(p.nombre).toBe("Refrigeradora Samsung 13 pies");
    expect(p.descripcion).toBe("Refrigeradora Samsung 13 pies");
    expect(p.precioProveedor).toBe("725");
    expect(p.precioEtiqueta).toBe("");
  });

  it("la fila vacía inicial se reemplaza, una con datos no", () => {
    expect(esProductoVacio(nuevoProducto())).toBe(true);
    expect(esProductoVacio({ ...nuevoProducto(), precioProveedor: "10" })).toBe(false);
  });
});

describe("«Copiar ficha» con formato de WhatsApp", () => {
  it("llena modelo, descripción y precio aunque traiga emojis, negritas y enlace", () => {
    const ficha = "📦 *Refrigeradora Samsung 13 pies*\n• *Modelo:* RT38K5930SL\n• *Precio:* B/. 725.00\n🔗 https://claude.ai/artifact/abc";
    const [a] = leerArticulosCopiados(ficha);
    expect(a?.modelo).toBe("RT38K5930SL");
    expect(a?.descripcion).toBe("Refrigeradora Samsung 13 pies");
    expect(a?.precio).toBe(725);
  });
});

describe("ficha sin precio reconocible", () => {
  it("igual llena modelo y descripción, con precio vacío para escribirlo a mano", () => {
    const [a] = leerFicha("Abanico de 16 pulgadas color blanco NST STE-40HAJEE\nMarca: NST\nDisponibilidad: En stock");
    expect(a).toMatchObject({ modelo: "STE-40HAJEE", descripcion: "Abanico de 16 pulgadas color blanco NST STE-40HAJEE", precio: 0, proveedor: "NST" });
  });
  it("un enlace solo sigue sin agregar nada", () => {
    expect(leerFicha("https://claude.ai/artifact/abc")).toEqual([]);
  });
});

describe("ficha real de la lista de precios («Copiar ficha»)", () => {
  it("saca modelo con paréntesis, proveedor, descripción y precio", () => {
    const ficha = [
      "AB-857463IN1(B) (Premier)",
      "Abanicos",
      'ABANICO 18" (3 EN 1) PEDESTAL, 6 ASPAS, NEGRO (MAR',
      "Tipo: Abanicos",
      "Precio: $23.00",
      "https://a5b1784c.frame.claudeusercontent.com/_f/1796837352-9413/?__frame_v=manifest.json&__frame_reload=1#p-premier-ab-857463in1-b",
    ].join("\n");
    expect(leerFicha(ficha)).toEqual([
      { modelo: "AB-857463IN1(B)", descripcion: 'ABANICO 18" (3 EN 1) PEDESTAL, 6 ASPAS, NEGRO (MAR', precio: 23, proveedor: "Premier" },
    ]);
  });
});
