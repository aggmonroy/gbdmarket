import { describe, expect, it } from "vitest";
import { inventarioCompleto, leerReporteVentas, SUCURSAL_CAJERO } from "../src/lib/inventario-pdf";

describe("inventario con PDF del sistema y ventas", () => {
  it("disponible = sistema + recibido − enviado − vendido", () => {
    const inv = inventarioCompleto(
      [{ sucursal: "Las Tablas", bodega: "01", codigo: "AB422", articulo: "ABANICO ACONDICIONADOR DE AIRE", cantidad: 5 }],
      [{ origen: "Las Tablas", destino: "Tonosí", lineas: [{ codigo: "AB422", articulo: "Abanico", cantidad: "2" }] }],
      [{ factura: "1", sucursal: "Las Tablas", bodega: "01", codigo: "AB422", articulo: "ABANICO ACONDICIONADOR DE AIRE", cantidad: 1 }],
    );
    expect(inv["Las Tablas"][0]).toMatchObject({ sistema: 5, salidas: 2, vendido: 1, disponible: 2 });
    expect(inv["Tonosí"][0].disponible).toBe(2);
  });
  it("las ventas de LBVJIMENEZ se asignan a Tonosí", () => {
    expect(SUCURSAL_CAJERO.LBVJIMENEZ).toBe("Tonosí");
    const items = [
      { x: 10, y: 700, s: "CAJERO:", page: 1 }, { x: 56, y: 701, s: "LBVJIMENEZ", page: 1 },
      { x: 13, y: 680, s: "FACTURA", page: 1 },
      { x: 19, y: 660, s: "900", page: 1 }, { x: 531, y: 660, s: "01", page: 1 },
      { x: 41, y: 600, s: "01", page: 1 }, { x: 54, y: 600, s: "9999999999", page: 1 },
      { x: 113, y: 600, s: "AB422", page: 1 }, { x: 189, y: 600, s: "ABANICO", page: 1 }, { x: 400, y: 600, s: "2.00", page: 1 },
    ];
    expect(leerReporteVentas(items)[0]).toMatchObject({ sucursal: "Tonosí", cantidad: 2, factura: "900" });
  });
});
