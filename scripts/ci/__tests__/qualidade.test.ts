import { describe, it, expect } from "vitest";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { secaoDeComando, secaoDeCobertura } = require("../lib/qualidade.cjs");

describe("seções de qualidade", () => {
  it("lint sem erro e sem aviso passa; com aviso só avisa; com erro falha", () => {
    expect(secaoDeComando("lint", "Lint", { codigo: 0 }).status).toBe("passou");
    expect(secaoDeComando("lint", "Lint", { codigo: 0, avisos: 5 }).status).toBe("aviso");
    expect(secaoDeComando("lint", "Lint", { codigo: 1, erros: 2 }).status).toBe("falhou");
  });
  it("cobertura mostra os números e falha abaixo do mínimo", () => {
    const r = { total: { lines: { pct: 80.04 }, branches: { pct: 70 }, functions: { pct: 90 } } };
    expect(secaoDeCobertura(r).status).toBe("passou");
    expect(secaoDeCobertura(r, { minimo: 85 }).status).toBe("falhou");
  });
  it("sem relatório de cobertura vira 'nao-rodou', nunca 'passou'", () => {
    expect(secaoDeCobertura(null).status).toBe("nao-rodou");
  });
});
