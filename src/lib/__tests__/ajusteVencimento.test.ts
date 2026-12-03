import { describe, expect, test } from "vitest";
import { calcularAjusteDeVencimento, escolherRecebimentoDoAjuste } from "../ajusteVencimento";

// Issue #146 (Cadu, 30/nov a 3/dez/2026): trocar o dia de vencimento só mudava a data; os dias entre a
// data antiga e a nova ficavam sem acerto. Mais tarde = cobra os dias; mais cedo = desconta os dias.
describe("ajuste de vencimento: dia mais TARDE cobra os dias de diferença", () => {
  test("exemplo do Cadu: dia 5 -> 15, aluguel 3.000,00 = 10 dias = 1.000,00", () => {
    const r = calcularAjusteDeVencimento({ vencimentoAntigo: "2026-12-05", novoDia: 15, aluguel: 3000, garagem: 0 });
    expect(r.novaData).toBe("2026-12-15");
    expect(r.tipo).toBe("cobranca");
    expect(r.dias).toBe(10);
    expect(r.total).toBe(1000);
    expect(r.linhas).toEqual([
      { description: "Aluguel - 10 dias a mais (vencimento mudou de 05/12 para 15/12)", amount: 1000, type: "addition" },
    ]);
  });

  test("aluguel 1.650,00, 15 -> 30 em novembro = 15 dias = 825,00", () => {
    const r = calcularAjusteDeVencimento({ vencimentoAntigo: "2026-11-15", novoDia: 30, aluguel: 1650, garagem: 0 });
    expect(r.dias).toBe(15);
    expect(r.total).toBe(825);
  });

  test("garagem é calculada separada e somada", () => {
    const r = calcularAjusteDeVencimento({ vencimentoAntigo: "2030-01-10", novoDia: 20, aluguel: 3000, garagem: 300 });
    expect(r.dias).toBe(10);
    expect(r.linhas.map((l) => l.amount)).toEqual([1000, 100]);
    expect(r.linhas[1].description).toBe("Garagem - 10 dias a mais (vencimento mudou de 10/01 para 20/01)");
    expect(r.total).toBe(1100);
  });

  test("dia 31 num mês de 30 dias usa o último dia do mês", () => {
    const r = calcularAjusteDeVencimento({ vencimentoAntigo: "2026-11-15", novoDia: 31, aluguel: 3000, garagem: 0 });
    expect(r.novaData).toBe("2026-11-30");
    expect(r.dias).toBe(15);
  });

  test("1 dia fica no singular", () => {
    const r = calcularAjusteDeVencimento({ vencimentoAntigo: "2026-12-05", novoDia: 6, aluguel: 3000, garagem: 0 });
    expect(r.linhas[0].description).toBe("Aluguel - 1 dia a mais (vencimento mudou de 05/12 para 06/12)");
  });
});

describe("ajuste de vencimento: dia mais CEDO desconta os dias já pagos (decisão do Cadu, 3/dez/2026)", () => {
  test("dia 15 -> 1, aluguel 3.000,00 = 14 dias = desconto de 1.400,00", () => {
    const r = calcularAjusteDeVencimento({ vencimentoAntigo: "2026-12-15", novoDia: 1, aluguel: 3000, garagem: 0 });
    expect(r.novaData).toBe("2026-12-01");
    expect(r.tipo).toBe("desconto");
    expect(r.dias).toBe(14);
    expect(r.total).toBe(-1400);
    expect(r.linhas).toEqual([
      { description: "Desconto do aluguel - 14 dias já pagos (vencimento mudou de 15/12 para 01/12)", amount: -1400, type: "deduction" },
    ]);
  });

  test("garagem também ganha desconto, em linha separada", () => {
    const r = calcularAjusteDeVencimento({ vencimentoAntigo: "2030-01-20", novoDia: 10, aluguel: 3000, garagem: 300 });
    expect(r.linhas.map((l) => l.amount)).toEqual([-1000, -100]);
    expect(r.linhas[1].description).toBe("Desconto da garagem - 10 dias já pagos (vencimento mudou de 20/01 para 10/01)");
    expect(r.total).toBe(-1100);
  });

  test("ida e volta se anulam: 1 -> 15 cobra o que 15 -> 1 devolve", () => {
    const ida = calcularAjusteDeVencimento({ vencimentoAntigo: "2026-12-01", novoDia: 15, aluguel: 2000, garagem: 0 });
    const volta = calcularAjusteDeVencimento({ vencimentoAntigo: "2026-12-15", novoDia: 1, aluguel: 2000, garagem: 0 });
    expect(ida.total + volta.total).toBe(0);
  });

  test("mesmo dia: nenhum ajuste", () => {
    const r = calcularAjusteDeVencimento({ vencimentoAntigo: "2026-12-15", novoDia: 15, aluguel: 3000, garagem: 0 });
    expect(r.tipo).toBe("nenhum");
    expect(r.linhas).toEqual([]);
    expect(r.total).toBe(0);
  });
});

// Regra do Cadu (3/dez/2026): o ajuste vai para o recebimento do MÊS ATUAL; se ele já está pago, para o
// mês seguinte. Meses passados em aberto (atrasados, ou fev a dez/2025 nunca baixados) não levam nada.
describe("qual recebimento leva o ajuste", () => {
  const r = (id: string, due: string, extra: object = {}) => ({ id, due_date: due, ...extra });
  const HOJE = "2026-12-10";

  test("cenário 1: mês atual em aberto (atrasado) leva o ajuste", () => {
    const abertos = [r("dez", "2026-12-05"), r("jan", "2027-01-05")];
    expect(escolherRecebimentoDoAjuste(abertos, HOJE)?.id).toBe("dez");
  });

  test("cenário 2: 3 meses atrasados antes do atual -> o ajuste vai para o mês atual", () => {
    const abertos = [r("set", "2026-09-05"), r("out", "2026-10-05"), r("nov", "2026-11-05"), r("dez", "2026-12-05"), r("jan", "2027-01-05")];
    expect(escolherRecebimentoDoAjuste(abertos, HOJE)?.id).toBe("dez");
  });

  test("cenário 3: mês atual já pago (não está na lista de abertos) -> vai para o mês seguinte", () => {
    const abertos = [r("jan", "2027-01-05"), r("fev", "2027-02-05")];
    expect(escolherRecebimentoDoAjuste(abertos, HOJE)?.id).toBe("jan");
  });

  test("J. Colombo: fev a dez/2025 esquecidos em aberto não levam nada, dezembro leva", () => {
    const abertos = [r("fev25", "2025-02-01"), r("dez25", "2025-12-01"), r("dez26", "2026-12-01"), r("jan27", "2027-01-01")];
    expect(escolherRecebimentoDoAjuste(abertos, "2026-12-02")?.id).toBe("dez26");
  });

  test("só tem meses passados em aberto: não há onde colocar", () => {
    expect(escolherRecebimentoDoAjuste([r("nov", "2026-11-05")], HOJE)).toBeUndefined();
  });

  test("ignora fim de contrato, acordo e rescisão", () => {
    const abertos = [r("fim", "2026-12-05", { contract_end: true }), r("acordo", "2026-12-05", { payment_kind: "agreement" }), r("resc", "2026-12-05", { payment_kind: "termination" }), r("jan", "2027-01-05")];
    expect(escolherRecebimentoDoAjuste(abertos, HOJE)?.id).toBe("jan");
  });
});
