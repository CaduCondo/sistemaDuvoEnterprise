import { describe, expect, test } from "vitest";
import { calcularAjusteDeVencimento, escolherRecebimentoDoAjuste } from "../ajusteVencimento";

// Issue #146 (Cadu, produção, 30/nov/2026): trocar o dia de vencimento de 15 para 30 só mudava a
// data; os dias entre a data antiga e a nova ficavam sem cobrança.
describe("ajuste de vencimento: cobra os dias de diferença (#146)", () => {
  test("exemplo do Cadu: 15 -> 30 em novembro, aluguel 1.650,00 = 15 dias = 825,00", () => {
    const r = calcularAjusteDeVencimento({ vencimentoAntigo: "2026-11-15", novoDia: 30, aluguel: 1650, garagem: 0 });
    expect(r.novaData).toBe("2026-11-30");
    expect(r.dias).toBe(15);
    expect(r.aluguel).toBe(825);
    expect(r.garagem).toBe(0);
    expect(r.total).toBe(825);
  });

  test("garagem é calculada separada e somada", () => {
    const r = calcularAjusteDeVencimento({ vencimentoAntigo: "2030-01-10", novoDia: 20, aluguel: 3000, garagem: 300 });
    expect(r.dias).toBe(10);
    expect(r.aluguel).toBe(1000);
    expect(r.garagem).toBe(100);
    expect(r.total).toBe(1100);
  });

  test("novo dia mais CEDO: só troca a data, não cobra nem devolve nada", () => {
    const r = calcularAjusteDeVencimento({ vencimentoAntigo: "2026-11-30", novoDia: 15, aluguel: 1650, garagem: 0 });
    expect(r.novaData).toBe("2026-11-15");
    expect(r.dias).toBe(0);
    expect(r.total).toBe(0);
  });

  test("mesmo dia: nada a cobrar", () => {
    const r = calcularAjusteDeVencimento({ vencimentoAntigo: "2026-11-15", novoDia: 15, aluguel: 1650, garagem: 0 });
    expect(r.dias).toBe(0);
    expect(r.total).toBe(0);
  });

  test("mês que não tem o dia (31 em novembro) usa o último dia do mês", () => {
    const r = calcularAjusteDeVencimento({ vencimentoAntigo: "2026-11-15", novoDia: 31, aluguel: 1650, garagem: 0 });
    expect(r.novaData).toBe("2026-11-30");
    expect(r.dias).toBe(15);
  });

  test("a descrição diz os dias e as datas (para o detalhamento do recebimento)", () => {
    const r = calcularAjusteDeVencimento({ vencimentoAntigo: "2026-11-15", novoDia: 30, aluguel: 1650, garagem: 0 });
    expect(r.descricaoAluguel).toBe("Aluguel - Ajuste do novo vencimento (15 dias, de 15/11 para 30/11)");
    expect(r.descricaoGaragem).toBe("Garagem - Ajuste do novo vencimento (15 dias, de 15/11 para 30/11)");
  });
});

// Teste do Cadu (DEV, J. Colombo apto 03, dia 1 -> 15): havia 11 recebimentos de 2025 gravados como
// pendentes (nunca baixados) e a cobrança dos dias foi parar no de fev/2025; o de dezembro ficou sem nada.
// Regra: leva a cobrança o PRIMEIRO recebimento regular em aberto DEPOIS do último já pago/parcial.
describe("qual recebimento leva a cobrança dos dias", () => {
  const r = (id: string, due: string, extra: object = {}) => ({ id, due_date: due, ...extra });

  test("J. Colombo: pula os antigos esquecidos em aberto e escolhe o primeiro depois do último pago", () => {
    const lista = [r("fev25", "2025-02-01"), r("mai25", "2025-05-01"), r("dez26", "2026-12-01"), r("jan27", "2027-01-01")];
    expect(escolherRecebimentoDoAjuste(lista, "2026-11-01")?.id).toBe("dez26");
  });

  test("nada pago ainda: é o primeiro da fila", () => {
    const lista = [r("dez26", "2026-12-01"), r("jan27", "2027-01-01")];
    expect(escolherRecebimentoDoAjuste(lista, null)?.id).toBe("dez26");
  });

  test("recebimento atrasado logo depois do último pago também é o escolhido (data nova antes de hoje)", () => {
    const lista = [r("nov26", "2026-11-01", { status: "overdue" }), r("dez26", "2026-12-01")];
    expect(escolherRecebimentoDoAjuste(lista, "2026-10-01")?.id).toBe("nov26");
  });

  test("ignora fim de contrato, acordo e rescisão", () => {
    const lista = [r("fim", "2026-12-01", { contract_end: true }), r("acordo", "2026-12-01", { payment_kind: "agreement" }), r("resc", "2026-12-01", { payment_kind: "termination" }), r("jan27", "2027-01-01")];
    expect(escolherRecebimentoDoAjuste(lista, null)?.id).toBe("jan27");
  });

  test("tudo antes do último pago: nada a escolher", () => {
    expect(escolherRecebimentoDoAjuste([r("a", "2025-02-01")], "2026-11-01")).toBeUndefined();
  });
});
