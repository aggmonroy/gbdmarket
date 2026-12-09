import { describe, expect, it } from "vitest";
import {
  CUENTAS_NT,
  FORMATOS_SIN_REGISTRO,
  calcularCuadreNT,
  codigoNotaCobro,
  cuadreNtInicial,
  recorteCedula,
} from "../src/lib/formatos-nuevos";

describe("Nota de morosidad", () => {
  it("numera la nota como LB-NC-(número)-(día-mes)-(año)", () => {
    expect(codigoNotaCobro("15", "2026-12-09")).toBe("LB-NC-15-09-12-2026");
  });
});

describe("Registro diario", () => {
  it("la autorización de dirección no guarda registro; las demás sí", () => {
    expect(FORMATOS_SIN_REGISTRO).toEqual(["autorizacion-direccion"]);
  });
});

describe("Foto de la cédula", () => {
  it("recorta al centro en proporción 8.5 × 5.5", () => {
    const ancha = recorteCedula(4000, 1100);
    expect(ancha).toEqual({ sx: 1150, sy: 0, sw: 1700, sh: 1100 });
    const alta = recorteCedula(850, 2000);
    expect(alta).toEqual({ sx: 0, sy: 725, sw: 850, sh: 550 });
  });
});

describe("Cuadre de NT", () => {
  it("empieza con todos los campos en 0 y las cuentas del Excel", () => {
    const c = cuadreNtInicial();
    expect(c.ventas).toHaveLength(40);
    expect(c.preNt).toHaveLength(21);
    expect(c.correccion).toHaveLength(21);
    expect(c.preNt.slice(0, 11).map((f) => f.codigo)).toEqual(CUENTAS_NT.map((x) => x.codigo));
    const r = calcularCuadreNT(c);
    expect([r.ventaBordados, r.ventaLinea, r.costoBordados, r.costoLinea, r.totalVentas, r.totalCostos]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(r.preNt).toEqual({ debito: 0, credito: 0 });
    expect(r.correccion).toEqual({ debito: 0, credito: 0 });
  });

  it("suma cada columna, junta bordados con línea blanca y suma débitos y créditos", () => {
    const c = cuadreNtInicial();
    c.ventas[0] = { ventaBordados: "10", ventaLinea: "100.50", costoBordados: "4", costoLinea: "60" };
    c.ventas[39] = { ventaBordados: "5.25", ventaLinea: "200", costoBordados: "2", costoLinea: "120.10" };
    c.preNt[0]!.debito = "315.75";
    c.preNt[5]!.credito = "300.50";
    c.preNt[6]!.credito = "15.25";
    c.correccion[1]!.debito = "20";
    const r = calcularCuadreNT(c);
    expect(r.ventaBordados).toBe(15.25);
    expect(r.ventaLinea).toBe(300.5);
    expect(r.totalVentas).toBe(315.75);
    expect(r.costoBordados).toBe(6);
    expect(r.costoLinea).toBe(180.1);
    expect(r.totalCostos).toBe(186.1);
    expect(r.preNt).toEqual({ debito: 315.75, credito: 315.75 });
    expect(r.correccion).toEqual({ debito: 20, credito: 0 });
  });
});
