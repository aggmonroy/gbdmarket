import { describe, expect, it } from "vitest";
import { codigoNota, destinatarioNota, esNota, inicioDeMes, numeraNota, ordenarRango, siguienteNumeroNota } from "../src/lib/notas-registro";
import { ajusteCedula, bordeCedula, cedulaDePie } from "../src/lib/formatos-nuevos";

describe("registro de notas", () => {
  it("las tres notas comparten la secuencia; los demás formatos no", () => {
    expect(["nota-morosa", "pignorar-ahorros", "transferencia-ahorros"].every(esNota)).toBe(true);
    expect(esNota("orden-cheque")).toBe(false);
    expect(esNota("toString")).toBe(false);
  });

  it("la secuencia es automática: sigue al último número y empieza en 1", () => {
    expect(siguienteNumeroNota(null)).toBe(1);
    expect(siguienteNumeroNota(undefined)).toBe(1);
    expect(siguienteNumeroNota(15)).toBe(16);
  });

  it("guarda el destinatario de cada nota", () => {
    expect(destinatarioNota("nota-morosa", { nombre: " JUAN PEREZ " })).toBe("JUAN PEREZ");
    expect(destinatarioNota("pignorar-ahorros", { nombre: "ANA RUIZ" })).toBe("Cooperativa Gladys B. de Ducasa, R.L. (asociado: ANA RUIZ)");
    expect(destinatarioNota("nota-morosa", null)).toBe("");
    expect(destinatarioNota("nota-interna", { destinatario: { texto: "Licda. Elena Moreno\nGerente General\nE. S. D." } })).toBe("Licda. Elena Moreno, Gerente General");
    expect(esNota("nota-interna")).toBe(true);
  });

  it("en diciembre de 2026 no hay secuencia; desde enero de 2027 se numera", () => {
    expect(numeraNota("2026-12-09")).toBe(false);
    expect(numeraNota("2026-12-31")).toBe(false);
    expect(numeraNota("2027-01-01")).toBe(true);
    expect(codigoNota("nota-morosa", null, "2026-12-09")).toBe("LB-NC-09-12-2026");
    expect(codigoNota("pignorar-ahorros", null, "2026-12-09")).toBe("Sin número");
  });

  it("arma el código de la nota con su número", () => {
    expect(codigoNota("nota-morosa", 15, "2026-12-09")).toBe("LB-NC-15-09-12-2026");
    expect(codigoNota("transferencia-ahorros", 16, "2026-12-09")).toBe("Nota N.º 16");
  });

  it("el rango de fechas arranca el primer día del mes y nunca queda al revés", () => {
    expect(inicioDeMes("2026-12-09")).toBe("2026-12-01");
    expect(ordenarRango("2026-12-09", "2026-12-01")).toEqual(["2026-12-01", "2026-12-09"]);
    expect(ordenarRango("2026-12-01", "2026-12-09")).toEqual(["2026-12-01", "2026-12-09"]);
  });
});

/** Imagen RGBA con un fondo parejo y un rectángulo de otro color. */
function imagen(w: number, h: number, fondo: number, caja?: { x: number; y: number; w: number; h: number; color: number }) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dentro = caja && x >= caja.x && x < caja.x + caja.w && y >= caja.y && y < caja.y + caja.h;
      const c = dentro ? caja.color : fondo;
      px.set([c, c, c, 255], (y * w + x) * 4);
    }
  }
  return px;
}

describe("recorte automático de la cédula", () => {
  it("encuentra el borde de la cédula sobre un fondo parejo", () => {
    const px = imagen(100, 80, 30, { x: 20, y: 15, w: 62, h: 40, color: 220 });
    expect(bordeCedula(px, 100, 80)).toEqual({ x: 20, y: 15, w: 62, h: 40 });
  });

  it("no toma una mota suelta como parte de la cédula", () => {
    const px = imagen(100, 80, 240, { x: 20, y: 15, w: 62, h: 40, color: 60 });
    px.set([0, 0, 0, 255], (5 * 100 + 95) * 4);
    expect(bordeCedula(px, 100, 80)).toEqual({ x: 20, y: 15, w: 62, h: 40 });
  });

  it("sin fondo alrededor (foto ya ajustada) no recorta", () => {
    expect(bordeCedula(imagen(100, 80, 200), 100, 80)).toBeNull();
    const pegada = imagen(100, 80, 30, { x: 0, y: 0, w: 100, h: 60, color: 220 });
    expect(bordeCedula(pegada, 100, 80)).toBeNull();
  });

  it("usa la cédula completa cuando su proporción coincide, y el centro cuando no", () => {
    expect(ajusteCedula(620, 400, true)).toEqual({ sx: 0, sy: 0, sw: 620, sh: 400 });
    expect(ajusteCedula(1000, 400, true)).toEqual({ sx: 191, sy: 0, sw: 618, sh: 400 });
    expect(ajusteCedula(620, 400, false)).toEqual({ sx: 1, sy: 0, sw: 618, sh: 400 });
  });

  it("acuesta la cédula fotografiada de pie", () => {
    expect(cedulaDePie(400, 620)).toBe(true);
    expect(cedulaDePie(620, 400)).toBe(false);
  });
});
