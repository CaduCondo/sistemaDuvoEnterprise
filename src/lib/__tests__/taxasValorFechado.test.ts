import { describe, expect, test } from "vitest";
import {
  usaValorFechado,
  calcularTaxasDoPeriodo,
  taxasDoSistemaPorMes,
  regrasDaConfig,
} from "../historicoTaxas";

/** Issue #172 -- a partir de jan/2027, Taxa Adm R$ 10.000 e Ger R$ 4.000 fechadas por mês. */

const base = {
  percentualAdm: 5,
  percentualGer: 3,
  locaisIsentosAdm: ["isento"],
  locaisIsentosGer: ["isento"],
};
const fechado = { ...base, valorFechado: { adm: 10000, ger: 4000, inicioAno: 2027, inicioMes: 1 } };

describe("usaValorFechado", () => {
  test("só a partir do mês de início", () => {
    expect(usaValorFechado(fechado, 2026, 12)).toBe(false);
    expect(usaValorFechado(fechado, 2027, 1)).toBe(true);
    expect(usaValorFechado(fechado, 2028, 5)).toBe(true);
  });
  test("modo porcentagem nunca usa valor fechado", () => {
    expect(usaValorFechado(base, 2027, 1)).toBe(false);
  });
});

describe("calcularTaxasDoPeriodo", () => {
  const linhas = [
    { paidAmount: 50000, status: "paid", locationId: "a", mes: 1 },
    { paidAmount: 1000, status: "paid", locationId: "isento", mes: 1 },
  ];

  test("mês de 2027: valor fechado, sem olhar o recebido nem as isenções", () => {
    const r = calcularTaxasDoPeriodo(linhas, fechado, 2027, [1]);
    expect(r.taxaAdm).toBe(10000);
    expect(r.taxaGer).toBe(4000);
  });

  test("mês sem nenhum recebimento também tem a taxa fechada", () => {
    const r = calcularTaxasDoPeriodo([], fechado, 2027, [2, 3]);
    expect(r.taxaAdm).toBe(20000);
    expect(r.taxaGer).toBe(8000);
  });

  test("mês de 2026 continua em porcentagem", () => {
    const r = calcularTaxasDoPeriodo(linhas, fechado, 2026, [1]);
    expect(r.taxaAdm).toBeCloseTo(2500);
    expect(r.taxaGer).toBeCloseTo(1500);
  });

  test("início no meio do ano: antes porcentagem, depois fechado", () => {
    const meio = { ...base, valorFechado: { adm: 10000, ger: 4000, inicioAno: 2027, inicioMes: 2 } };
    const r = calcularTaxasDoPeriodo(
      [...linhas, { paidAmount: 9999, status: "paid", locationId: "a", mes: 2 }],
      meio,
      2027,
      [1, 2]
    );
    expect(r.taxaAdm).toBeCloseTo(2500 + 10000);
    expect(r.taxaGer).toBeCloseTo(1500 + 4000);
  });
});

describe("taxasDoSistemaPorMes com valor fechado (histórico #156)", () => {
  test("2027: todos os meses com 10.000 e 4.000", () => {
    const r = taxasDoSistemaPorMes([], fechado, 2027);
    expect(r.adm).toEqual(Array(12).fill(10000));
    expect(r.ger).toEqual(Array(12).fill(4000));
  });
  test("2026: continua porcentagem", () => {
    const r = taxasDoSistemaPorMes(
      [{ paid_amount: 1000, status: "paid", reference_month: "03", partial_payments: [] }],
      fechado,
      2026
    );
    expect(r.adm[2]).toBe(50);
    expect(r.adm[0]).toBe(0);
  });
});

describe("regrasDaConfig", () => {
  test("lê o modo e o início da configuração", () => {
    const r = regrasDaConfig(
      {
        admin_fee_percentage: 6,
        management_fee_percentage: 2,
        fee_mode: "fixed",
        admin_fee_fixed_amount: "10000",
        management_fee_fixed_amount: 4000,
        fixed_fee_start: "2027-01-01",
      },
      [],
      []
    );
    expect(r.percentualAdm).toBe(6);
    expect(r.valorFechado).toEqual({ adm: 10000, ger: 4000, inicioAno: 2027, inicioMes: 1 });
  });
  test("valor preenchido vale mesmo sem fee_mode (sem botão de ligar)", () => {
    const r = regrasDaConfig(
      { admin_fee_fixed_amount: 10000, management_fee_fixed_amount: 4000, fixed_fee_start: "2027-01-01" },
      [],
      []
    );
    expect(r.valorFechado).toEqual({ adm: 10000, ger: 4000, inicioAno: 2027, inicioMes: 1 });
  });
  test("valores zerados (ou sem configuração) ficam só em porcentagem", () => {
    expect(
      regrasDaConfig({ fee_mode: "fixed", admin_fee_fixed_amount: 0, management_fee_fixed_amount: 0 }, [], []).valorFechado
    ).toBeNull();
    const vazio = regrasDaConfig(null, [], []);
    expect(vazio.valorFechado).toBeNull();
    expect(vazio.percentualAdm).toBe(5);
    expect(vazio.percentualGer).toBe(3);
  });
});
