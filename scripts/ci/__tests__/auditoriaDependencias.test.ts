import { describe, it, expect } from "vitest";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { secaoDeAuditoria } = require("../lib/auditoriaDependencias.cjs");

const v = (o: object) => ({ metadata: { vulnerabilities: { low: 0, moderate: 0, high: 0, critical: 0, total: 0, ...o } }, vulnerabilities: {} });

describe("seção de auditoria de dependências", () => {
  it("passa quando não há falha alta nem crítica", () => {
    expect(secaoDeAuditoria(v({ moderate: 3, total: 3 })).status).toBe("passou");
  });
  it("avisa (sem barrar) quando há falha alta ou crítica", () => {
    const s = secaoDeAuditoria(v({ high: 2, critical: 1, total: 3 }));
    expect(s.status).toBe("aviso");
    expect(s.numeros.avisos).toBe(3);
  });
  it("barra quando a regra de barrar está ligada", () => {
    expect(secaoDeAuditoria(v({ critical: 1, total: 1 }), { barrar: true }).status).toBe("falhou");
  });
  it("sem resultado do npm audit vira 'nao-rodou' (nunca 'passou')", () => {
    expect(secaoDeAuditoria(null).status).toBe("nao-rodou");
  });
});
