import { describe, expect, test } from "vitest";
import {
  calcularTaxas,
  linhasDoRecebimentoParaTaxa,
  taxasDoSistemaPorMes,
  totalDoAno,
  diferencaParaOSistema,
  arredondarCentavos,
} from "../historicoTaxas";

/** Issue #156 -- histórico anual de pagamento das Taxas Adm e Ger. */

const regras = {
  percentualAdm: 5,
  percentualGer: 3,
  locaisIsentosAdm: ["isento-adm"],
  locaisIsentosGer: ["isento-ger"],
};

describe("calcularTaxas (mesma regra dos cards)", () => {
  test("5% e 3% sobre o pago dos status pago/parcial/renegociado", () => {
    const r = calcularTaxas(
      [
        { paidAmount: 1000, status: "paid", paymentKind: "rent", locationId: "a" },
        { paidAmount: 500, status: "partial", locationId: "a" },
        { paidAmount: 200, status: "renegotiated", locationId: "a" },
        { paidAmount: 999, status: "pending", locationId: "a" },
      ],
      regras
    );
    expect(r.taxaAdm).toBeCloseTo(85);
    expect(r.taxaGer).toBeCloseTo(51);
  });

  test("rescisão e valores negativos ficam de fora (#49)", () => {
    const r = calcularTaxas(
      [
        { paidAmount: 1000, status: "paid", paymentKind: "termination", locationId: "a" },
        { paidAmount: -300, status: "paid", locationId: "a" },
      ],
      regras
    );
    expect(r.taxaAdm).toBe(0);
    expect(r.taxaGer).toBe(0);
  });

  test("local isento de uma taxa só não paga aquela taxa", () => {
    const r = calcularTaxas(
      [
        { paidAmount: 1000, status: "paid", locationId: "isento-adm" },
        { paidAmount: 1000, status: "paid", locationId: "isento-ger" },
      ],
      regras
    );
    expect(r.taxaAdm).toBeCloseTo(50);
    expect(r.taxaGer).toBeCloseTo(30);
  });
});

describe("linhasDoRecebimentoParaTaxa (igual à tabela de Recebimentos)", () => {
  test("sem histórico de pagamentos: uma linha com o paid_amount e o status do boleto", () => {
    const linhas = linhasDoRecebimentoParaTaxa({
      paid_amount: 1200,
      status: "partial",
      payment_kind: "rent",
      reference_month: "03",
      partial_payments: null,
      rentals: { properties: { location_id: "a" } },
    });
    expect(linhas).toEqual([
      { paidAmount: 1200, status: "partial", paymentKind: "rent", locationId: "a", mes: 3 },
    ]);
  });

  test("com histórico: uma linha 'paga' por pagamento feito, mesmo com o boleto em aberto", () => {
    const linhas = linhasDoRecebimentoParaTaxa({
      paid_amount: 700,
      status: "pending",
      reference_month: "1",
      partial_payments: [{ amount: 400 }, { amount: "300" }],
      rentals: { properties: { location_id: "b" } },
    });
    expect(linhas.map((l) => [l.paidAmount, l.status, l.mes])).toEqual([
      [400, "paid", 1],
      [300, "paid", 1],
    ]);
  });
});

describe("taxasDoSistemaPorMes", () => {
  test("separa por mês de referência e devolve sempre 12 meses", () => {
    const meses = taxasDoSistemaPorMes(
      [
        { paid_amount: 1000, status: "paid", reference_month: "01", rentals: { properties: { location_id: "a" } } },
        { paid_amount: 2000, status: "paid", reference_month: "01", rentals: { properties: { location_id: "a" } } },
        { paid_amount: 1000, status: "paid", reference_month: "12", rentals: { properties: { location_id: "a" } } },
      ],
      regras
    );
    expect(meses.adm).toHaveLength(12);
    expect(meses.adm[0]).toBe(150);
    expect(meses.ger[0]).toBe(90);
    expect(meses.adm[1]).toBe(0);
    expect(meses.adm[11]).toBe(50);
  });
});

describe("totais e diferença", () => {
  test("total do ano do exemplo do Cadu (Taxa Adm 2026) = R$ 89.989,81", () => {
    const pagos = [7000, 8362.57, 6634.95, 6867.9, 6816.48, 7143.52, 7157.78, 7948.79, 7621.56, 8357.42, 8078.84, 8000];
    expect(totalDoAno(pagos)).toBe(89989.81);
  });

  test("meses sem valor não quebram o total", () => {
    expect(totalDoAno([100, null, undefined, 0.1, 0.2])).toBe(100.3);
  });

  test("diferença = sistema hoje - pago (Jan/2026: 6.113,35 - 7.000,00 = -886,65)", () => {
    expect(diferencaParaOSistema(7000, 6113.35)).toBe(-886.65);
  });

  test("sem valor pago registrado não há diferença", () => {
    expect(diferencaParaOSistema(null, 6113.35)).toBeNull();
  });

  test("arredonda centavos sem erro de vírgula flutuante", () => {
    expect(arredondarCentavos(0.1 + 0.2)).toBe(0.3);
    expect(arredondarCentavos(1.005)).toBe(1.01);
  });
});

describe("Rescisão única (#175): só aluguel/vaga proporcional e multa entram nas taxas", () => {
  const rescisao = (status: string) => ({
    payment_kind: "termination",
    status,
    paid_amount: 1350,
    reference_month: "11",
    termination_corrected_deposit: -6000,
    termination_additional_expenses: 1000,
    termination_discount: -100,
    termination_proportional_rent: 2500,
    termination_proportional_garage: 250,
    termination_penalty: 1000,
    rentals: { properties: { location_id: "a" } },
  });

  test("paga: base = 3.750 (sem caução, despesas e desconto)", () => {
    const linhas = linhasDoRecebimentoParaTaxa(rescisao("paid"));
    expect(linhas).toHaveLength(1);
    expect(linhas[0].paidAmount).toBe(3750);
    const r = calcularTaxas(linhas, regras);
    expect(r.taxaAdm).toBeCloseTo(187.5);
    expect(r.taxaGer).toBeCloseTo(112.5);
  });

  test("parcial ou pendente: ainda não entra", () => {
    expect(calcularTaxas(linhasDoRecebimentoParaTaxa(rescisao("partial")), regras).taxaAdm).toBe(0);
    expect(calcularTaxas(linhasDoRecebimentoParaTaxa(rescisao("pending")), regras).taxaAdm).toBe(0);
  });

  test("crédito de mês já pago (negativo) abate a taxa", () => {
    const r = calcularTaxas(
      linhasDoRecebimentoParaTaxa({ ...rescisao("paid"), termination_proportional_rent: -500, termination_proportional_garage: -50, termination_penalty: 0 }),
      regras
    );
    expect(r.taxaAdm).toBeCloseTo(-27.5);
  });

  test("Rescisão antiga (sem as colunas novas) continua de fora", () => {
    const antiga = { ...rescisao("paid"), termination_proportional_rent: null, termination_proportional_garage: null, termination_penalty: null };
    expect(calcularTaxas(linhasDoRecebimentoParaTaxa(antiga), regras).taxaAdm).toBe(0);
  });
});
