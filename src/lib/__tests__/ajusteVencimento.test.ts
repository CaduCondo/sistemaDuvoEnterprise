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

// #149-teste do Cadu (DEV, J. Colombo apto 03, dia 1 -> 15): a cobrança dos dias foi parar num
// recebimento de fev/2025 que continuava em aberto, e o de dezembro ficou sem nada.
describe("qual recebimento leva a cobrança dos dias", () => {
  const r = (id: string, due: string, extra: object = {}) => ({ id, due_date: due, ...extra });

  test("pula recebimento antigo ainda em aberto e escolhe o próximo a vencer", () => {
    const lista = [r("fev25", "2025-02-01"), r("mai25", "2025-05-01"), r("dez26", "2026-12-01"), r("jan27", "2027-01-01")];
    expect(escolherRecebimentoDoAjuste(lista, 15, "2026-12-02")?.id).toBe("dez26");
  });

  test("sem recebimento antigo em aberto, é o primeiro da fila (exemplo do Cadu)", () => {
    const lista = [r("dez26", "2026-12-01"), r("jan27", "2027-01-01")];
    expect(escolherRecebimentoDoAjuste(lista, 15, "2026-11-20")?.id).toBe("dez26");
  });

  test("ignora fim de contrato, acordo e rescisão", () => {
    const lista = [r("fim", "2026-12-01", { contract_end: true }), r("acordo", "2026-12-01", { payment_kind: "agreement" }), r("resc", "2026-12-01", { payment_kind: "termination" }), r("jan27", "2027-01-01")];
    expect(escolherRecebimentoDoAjuste(lista, 15, "2026-12-02")?.id).toBe("jan27");
  });

  test("se todos já venceram mesmo com a data nova, cai no mais antigo (como era antes)", () => {
    const lista = [r("a", "2025-02-01"), r("b", "2025-03-01")];
    expect(escolherRecebimentoDoAjuste(lista, 15, "2026-12-02")?.id).toBe("a");
  });

  test("sem nenhum recebimento regular: nada a escolher", () => {
    expect(escolherRecebimentoDoAjuste([r("x", "2026-12-01", { contract_end: true })], 15, "2026-12-02")).toBeUndefined();
  });
});
