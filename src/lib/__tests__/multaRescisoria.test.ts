import { describe, it, expect } from "vitest";
import { calcularMulta12Meses } from "../multaRescisoria";

// #182: LEMOS APTO 04 — início 10/01/2026, saída 10/12/2026 aparecia "Isento".
describe("calcularMulta12Meses (#182)", () => {
  it("saída no 12º mês (11 meses) NÃO é isenta: falta 1 mês", () => {
    expect(calcularMulta12Meses({ inicio: "2026-01-10", saida: "2026-12-10", aluguel: 1500 }))
      .toEqual({ isento: false, meses: 1, valor: 375 });
  });

  it("faltando menos de 1 mês ainda cobra 1 mês", () => {
    expect(calcularMulta12Meses({ inicio: "2026-01-10", saida: "2027-01-09", aluguel: 1500 }))
      .toEqual({ isento: false, meses: 1, valor: 375 });
  });

  it("com 12 meses completos é isento", () => {
    expect(calcularMulta12Meses({ inicio: "2026-01-10", saida: "2027-01-10", aluguel: 1500 }))
      .toEqual({ isento: true, meses: 0, valor: 0 });
  });

  it("depois de 12 meses continua isento", () => {
    expect(calcularMulta12Meses({ inicio: "2026-01-10", saida: "2027-06-01", aluguel: 1500 }).isento).toBe(true);
  });

  it("meio do contrato mantém a conta antiga (cenário BDD: 8 meses = 2.400,00)", () => {
    expect(calcularMulta12Meses({ inicio: "2026-06-01", saida: "2026-09-03", aluguel: 1200 }))
      .toEqual({ isento: false, meses: 8, valor: 2400 });
  });
});
