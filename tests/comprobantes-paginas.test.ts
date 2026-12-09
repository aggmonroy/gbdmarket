import { describe, expect, it } from "vitest";
import { paginasComprobantes } from "../src/lib/comprobantes-paginas";

describe("Comprobantes del arqueo", () => {
  it("coloca como máximo seis comprobantes por página y conserva todos en orden", () => {
    const comprobantes = Array.from({ length: 14 }, (_, i) => i + 1);
    const paginas = paginasComprobantes(comprobantes);
    expect(paginas.map((pagina) => pagina.length)).toEqual([6, 6, 2]);
    expect(paginas.flat()).toEqual(comprobantes);
    expect(paginasComprobantes(comprobantes.slice(0, 6))).toEqual([[1, 2, 3, 4, 5, 6]]);
    expect(paginasComprobantes([])).toEqual([]);
  });
});