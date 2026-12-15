import { describe, it, expect } from "vitest";
import { valorPagoComSinal } from "../valorPago";

describe("valorPagoComSinal — devolução aparece negativa na lista", () => {
  it("rescisão com devolução ao inquilino (JD. COLOMBO APTO 08): pago 5.121,36 de esperado -5.121,36 -> -5.121,36", () => {
    expect(valorPagoComSinal(5121.36, -5121.36)).toBe(-5121.36);
  });
  it("valor já gravado negativo continua negativo", () => {
    expect(valorPagoComSinal(-2071.2, -2071.2)).toBe(-2071.2);
  });
  it("aluguel comum continua positivo", () => {
    expect(valorPagoComSinal(3040, 3040)).toBe(3040);
  });
  it("esperado zero (sem caução a devolver) não muda o sinal", () => {
    expect(valorPagoComSinal(2800, 0)).toBe(2800);
  });
  it("valores vazios viram zero", () => {
    expect(valorPagoComSinal(null, undefined)).toBe(0);
  });
});
