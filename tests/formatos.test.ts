import { describe, expect, it } from "vitest";
import {
  totalAnulaciones,
  totalDepositos,
  arqueoInicial,
  calcularArqueo,
  estadoDiferencia,
  totalPedido,
  totalesHoras,
  totalesTraslado,
  trasladoInicial,
  errorSucursalesTraslado,
  sumarComprobantes,
} from "../src/lib/formatos";

describe("Arqueo de caja", () => {
  it("suma efectivo, Yappy, ACH y demás, resta el fondo de 500 y compara con recibos", () => {
    const a = arqueoInicial("caja");
    expect(a.fondo).toBe("500");
    a.billetes = ["0", "0", "3", "6", "75", "0"]; // 60 + 60 + 375 = 495
    a.monedas = ["0", "37", "0", "45", "16", "30", "25"]; // 37 + 11.25 + 1.6 + 1.5 + 0.25 = 51.60
    a.otros = ["0", "0", "20", "10", "0"]; // Yappy 20, ACH 10
    a.recibos = "70";
    const r = calcularArqueo(a);
    expect(r.efectivo).toBe(546.6);
    expect(r.totalDinero).toBe(576.6);
    expect(r.totalIngreso).toBe(76.6);
    expect(r.diferencia).toBe(6.6);
    expect(r.estado).toBe("Sobrante");
  });

  it("las celdas de Yappy, BAC, ACH y anulación suman varios comprobantes escritos como +10+15+20", () => {
    expect(sumarComprobantes("+10+15+20")).toBe(45);
    expect(sumarComprobantes("3 + 15 + 20")).toBe(38);
    expect(sumarComprobantes("12.50+7.25")).toBe(19.75);
    expect(sumarComprobantes("")).toBe(0);
    const a = arqueoInicial("caja");
    a.fondo = "0";
    a.otros = ["+100+50", "", "+10+15+20", "+5+5", "+2"]; // BAC 150, Yappy 45, ACH 10, anulación 2
    expect(calcularArqueo(a).totalDinero).toBe(207);
  });

  it("caja menuda usa comprobantes y fondo de 100", () => {
    const a = arqueoInicial("caja-menuda");
    expect(a.fondo).toBe("100");
    expect(a.otros).toHaveLength(1);
    a.billetes = ["0", "0", "2", "0", "0", "0"];
    a.otros = ["60"];
    expect(calcularArqueo(a).totalIngreso).toBe(0);
  });

  it("marca faltante, sobrante o no hay", () => {
    expect(estadoDiferencia(-0.01)).toBe("Faltante");
    expect(estadoDiferencia(0)).toBe("No hay");
    expect(estadoDiferencia(0.000001)).toBe("No hay");
    expect(estadoDiferencia(2)).toBe("Sobrante");
  });
});

describe("Pedido, traslados y horas", () => {
  it("pedido: total = cantidad × precio", () => {
    expect(
      totalPedido([
        { cantidad: "2", unidad: "UNIDADES", modelo: "", descripcion: "", precio: "125.50" },
        { cantidad: "3", unidad: "BULTOS", modelo: "", descripcion: "", precio: "10" },
      ]),
    ).toBe(281);
  });
  it("traslado: suma cantidades y precios", () => {
    expect(
      totalesTraslado([
        { articulo: "a", cantidad: "1", codigo: "", precio: "300" },
        { articulo: "b", cantidad: "1", codigo: "", precio: "45.5" },
      ]),
    ).toEqual({ cantidad: 2, precio: 345.5 });
  });
  it("horas: los descuentos negativos restan del total", () => {
    const l = { fecha: "", desde: "", hasta: "", justificacion: "" };
    expect(
      totalesHoras([
        { ...l, horas: "1", aplicable: "1" },
        { ...l, horas: "-0.5", aplicable: "-0.5" },
        { ...l, horas: "4.5", aplicable: "4" },
      ]),
    ).toEqual({ horas: 5, aplicable: 4.5 });
  });
});

describe("Traslados: sucursal de origen y destino", () => {
  it("envío a El Progreso trae el destino fijo y ambos traen origen", () => {
    const t = trasladoInicial("progreso");
    expect(t.destino).toBe("Punto de venta Coop. El Progreso, R.L.");
    expect(t.origen).not.toBe("");
    expect(trasladoInicial("linea-blanca").destino).toBe("");
  });
  it("exige origen y destino distintos", () => {
    expect(errorSucursalesTraslado({ origen: "", destino: "Sucursal Tonosí" })).toMatch(/origen/);
    expect(errorSucursalesTraslado({ origen: "Casa Matriz", destino: "" })).toMatch(/destino/);
    expect(errorSucursalesTraslado({ origen: "Casa Matriz", destino: "casa matriz" })).toMatch(/distintas/);
    expect(errorSucursalesTraslado({ origen: "Casa Matriz", destino: "Sucursal Tonosí" })).toBeNull();
  });
});


describe("arqueo: depósitos y anulaciones", () => {
  it("suma los depósitos de Banco Nacional, Banco General y voucher de BAC (admite +10+15+20)", () => {
    const a = { ...arqueoInicial("caja"), depositoNacional: "+100+50", depositoGeneral: "25", depositoBac: "+10+15+20" };
    expect(totalDepositos(a)).toBe(220);
  });
  it("suma devoluciones y anulaciones", () => {
    const a = { ...arqueoInicial("caja"), devolucionMonto: "12.50", anulacionMonto: "+5+2.5" };
    expect(totalAnulaciones(a)).toBe(20);
  });
});

describe("pedido: artículos de la lista de precios de proveedores", () => {
  it("llena la primera fila libre con modelo, descripción y precio, y agrega filas si no quedan", async () => {
    const { agregarArticulosAPedido, lineaPedidoVacia } = await import("../src/lib/formatos");
    const ocupada = { ...lineaPedidoVacia(), cantidad: "2", modelo: "A1", descripcion: "ESTUFA", precio: "100" };
    const r = agregarArticulosAPedido(
      [ocupada, lineaPedidoVacia()],
      [
        { modelo: "wt19dsb", descripcion: "Lavadora 19 kg", precio: 350.5 },
        { modelo: "RT38", descripcion: "Refrigeradora", precio: 600 },
      ],
    );
    expect(r).toHaveLength(3);
    expect(r[0]).toEqual(ocupada);
    expect(r[1]).toMatchObject({ cantidad: "1", modelo: "WT19DSB", descripcion: "LAVADORA 19 KG", precio: "350.50" });
    expect(r[2]).toMatchObject({ modelo: "RT38", descripcion: "REFRIGERADORA", precio: "600.00", unidad: "UNIDADES" });
  });
});
