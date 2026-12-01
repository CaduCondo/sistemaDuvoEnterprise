import { describe, expect, test } from "vitest";
import { calcularAjusteDeVencimento } from "../ajusteVencimento";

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
