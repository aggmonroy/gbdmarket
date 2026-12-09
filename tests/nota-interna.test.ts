import { describe, expect, it } from "vitest";
import { estiloTexto, notaInternaInicial, textoFormato } from "../src/lib/nota-interna";

describe("nota de comunicación interna", () => {
  it("trae destinatario, asunto, cuerpo, remitente, cargo, sección y anexos", () => {
    const n = notaInternaInicial();
    expect(Object.keys(n).sort()).toEqual(["anexos", "asunto", "cargo", "cuerpo", "destinatario", "fecha", "remitente", "seccion"]);
    expect(n.seccion).toBe("SECCIÓN LÍNEA BLANCA");
  });

  it("aplica las opciones de formato del texto", () => {
    expect(estiloTexto(textoFormato())).toEqual({ fontWeight: 400, fontStyle: "normal", textDecoration: "none", textAlign: "left" });
    expect(estiloTexto(textoFormato({ negrita: true, cursiva: true, subrayado: true, alineacion: "center" }))).toEqual({
      fontWeight: 700,
      fontStyle: "italic",
      textDecoration: "underline",
      textAlign: "center",
    });
  });
});
