import { describe, expect, it } from "vitest";
import { planoDeExclusao } from "../exclusaoLocacao";

describe("exclusão de locação (#201)", () => {
  const todos = ["paid", "partial", "pending", "overdue"];

  it("Sim: apaga a locação de verdade, levando TODOS os recebimentos", () => {
    const p = planoDeExclusao(todos, true);
    expect(p.apagarLocacaoDeVerdade).toBe(true);
    expect(p.arquivarLocacao).toBe(false);
  });

  it("Não: arquiva a locação e preserva pago/parcial; só pendente/atrasado saem", () => {
    const p = planoDeExclusao(todos, false);
    expect(p.arquivarLocacao).toBe(true);
    expect(p.apagarLocacaoDeVerdade).toBe(false);
    expect(p.statusApagados).toEqual(["pending", "overdue"]);
    expect(p.statusApagados).not.toContain("paid");
    expect(p.statusApagados).not.toContain("partial");
  });

  it("Não, sem nenhum pago/parcial: apaga a locação de verdade", () => {
    const p = planoDeExclusao(["pending", "overdue"], false);
    expect(p.apagarLocacaoDeVerdade).toBe(true);
    expect(p.arquivarLocacao).toBe(false);
  });
});
