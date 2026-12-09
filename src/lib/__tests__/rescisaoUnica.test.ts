import { describe, expect, test } from "vitest";
import {
  diasDoProporcional,
  acaoNoRecebimentoDoMes,
  montarRescisao,
  baseDasTaxasDaRescisao,
  totalDaRescisao,
  comoReceita,
} from "../rescisaoUnica";

/** Issue #175 -- rescisão em um recebimento só. Exemplo do Cadu: aluguel 3.000, vaga 300, vence dia 15. */

describe("diasDoProporcional (mês de 30 dias)", () => {
  test("saída 10/11, vencimento 15: antes, 25 dias (16/10 a 10/11)", () => {
    expect(diasDoProporcional("2026-11-10", 15)).toEqual({ situacao: "antes", dias: 25, inicio: "2026-10-16", fim: "2026-11-10" });
  });
  test("saída 27/11, vencimento 15: depois, 12 dias (16/11 a 27/11)", () => {
    expect(diasDoProporcional("2026-11-27", 15)).toEqual({ situacao: "depois", dias: 12, inicio: "2026-11-16", fim: "2026-11-27" });
  });
  test("saída no próprio dia do vencimento: 0 dias", () => {
    expect(diasDoProporcional("2026-11-15", 15).situacao).toBe("no_dia");
    expect(diasDoProporcional("2026-11-15", 15).dias).toBe(0);
  });
  test("JD. COLOMBO APTO 08: saída 09/11, vencimento 15 -> 24 dias", () => {
    expect(diasDoProporcional("2026-11-09", 15).dias).toBe(24);
  });
  test("janeiro antes do vencimento usa dezembro do ano anterior", () => {
    expect(diasDoProporcional("2027-01-05", 10)).toEqual({ situacao: "antes", dias: 25, inicio: "2026-12-11", fim: "2027-01-05" });
  });
  test("vencimento 31 em mês de 30 dias: dia 30 é o vencimento", () => {
    expect(diasDoProporcional("2026-11-30", 31).situacao).toBe("no_dia");
  });
});

describe("acaoNoRecebimentoDoMes", () => {
  test("antes + pendente: apaga", () => expect(acaoNoRecebimentoDoMes("antes", "pending")).toBe("apagar"));
  test("antes + pago: mantém e lança crédito", () => expect(acaoNoRecebimentoDoMes("antes", "paid")).toBe("manter_com_credito"));
  test("antes + parcial: mantém e lança crédito", () => expect(acaoNoRecebimentoDoMes("antes", "partial")).toBe("manter_com_credito"));
  test("depois: mantém", () => expect(acaoNoRecebimentoDoMes("depois", "pending")).toBe("manter"));
  test("no dia: mantém", () => expect(acaoNoRecebimentoDoMes("no_dia", "paid")).toBe("manter"));
  test("depois e sem recebimento do mês: cria o mês cheio", () => expect(acaoNoRecebimentoDoMes("depois", null)).toBe("criar_mes_cheio"));
  test("antes e sem recebimento do mês: nada", () => expect(acaoNoRecebimentoDoMes("antes", null)).toBe("nada"));
});

const base = {
  caucaoCorrigido: 6000,
  despesasAdicionais: 1000,
  aluguelMensal: 3000,
  garagemMensal: 300,
  diaVencimento: 15,
  multa: 1000,
  desconto: 100,
};

describe("montarRescisao", () => {
  test("antes do vencimento (10/11): 25 dias, base das taxas só aluguel+vaga+multa", () => {
    const r = montarRescisao({ ...base, dataSaida: "2026-11-10", acao: "apagar" });
    expect(r.aluguelProporcional).toBe(2500);
    expect(r.garagemProporcional).toBe(250);
    expect(r.caucao).toBe(-6000);
    expect(r.desconto).toBe(-100);
    expect(r.baseDasTaxas).toBe(3750);
    expect(r.total).toBe(-6000 + 1000 + 3750 - 100);
    expect(r.breakdown.map((l) => l.description)).toEqual([
      "Caução Corrigido p/ Devolução",
      "Despesas Adicionais",
      "Aluguel - Valor Proporcional *",
      "Vaga Garagem - Valor Proporcional *",
      "Multa Rescisória",
      "Valor Desconto",
    ]);
  });

  test("depois do vencimento (27/11): 12 dias", () => {
    const r = montarRescisao({ ...base, dataSaida: "2026-11-27", acao: "manter" });
    expect(r.aluguelProporcional).toBe(1200);
    expect(r.garagemProporcional).toBe(120);
    expect(r.baseDasTaxas).toBe(2320);
  });

  test("antes do vencimento com mês já pago: crédito negativo", () => {
    const r = montarRescisao({ ...base, dataSaida: "2026-11-10", acao: "manter_com_credito" });
    expect(r.aluguelProporcional).toBe(-500);
    expect(r.garagemProporcional).toBe(-50);
    expect(r.baseDasTaxas).toBe(450);
  });

  test("no dia do vencimento: sem linhas de proporcional", () => {
    const r = montarRescisao({ ...base, dataSaida: "2026-11-15", acao: "manter" });
    expect(r.aluguelProporcional).toBe(0);
    expect(r.breakdown.some((l) => l.description.startsWith("Aluguel"))).toBe(false);
  });

  test("sem caução: a linha da devolução existe zerada", () => {
    const r = montarRescisao({ ...base, caucaoCorrigido: 0, dataSaida: "2026-11-10", acao: "apagar" });
    expect(r.breakdown[0]).toMatchObject({ description: "Caução Corrigido p/ Devolução", amount: 0 });
  });
});

describe("baseDasTaxasDaRescisao", () => {
  test("Rescisão única soma as 3 colunas", () => {
    expect(
      baseDasTaxasDaRescisao({ payment_kind: "termination", termination_proportional_rent: "2500", termination_proportional_garage: 250, termination_penalty: 1000 })
    ).toBe(3750);
  });
  test("Rescisão antiga (colunas vazias): null", () => {
    expect(baseDasTaxasDaRescisao({ payment_kind: "termination" })).toBeNull();
  });
  test("aluguel comum: null", () => {
    expect(baseDasTaxasDaRescisao({ payment_kind: "rent", termination_penalty: 10 })).toBeNull();
  });
});

test("totalDaRescisao soma as quatro partes", () => {
  expect(totalDaRescisao({ caucao: -6000, despesas: 1000, baseDasTaxas: 3750, desconto: -100 })).toBe(-1350);
});

describe("comoReceita (Painel e gráficos)", () => {
  const nova = { payment_kind: "termination", status: "paid", expected_amount: -1350, paid_amount: 1350, termination_proportional_rent: 2500, termination_proportional_garage: 250, termination_penalty: 1000 };
  test("aluguel comum volta igual", () => {
    const p = { payment_kind: "rent", expected_amount: 3000, paid_amount: 3000, status: "paid" };
    expect(comoReceita(p)).toBe(p);
  });
  test("Rescisão única paga vira só a parte de receita", () => {
    expect(comoReceita(nova)).toMatchObject({ expected_amount: 3750, paid_amount: 3750, status: "paid" });
  });
  test("Rescisão única parcial ainda não conta como recebida", () => {
    expect(comoReceita({ ...nova, status: "partial" })).toMatchObject({ expected_amount: 3750, paid_amount: 0, status: "pending" });
  });
  test("Rescisão antiga fica de fora", () => {
    expect(comoReceita({ payment_kind: "termination", status: "paid" })).toBeNull();
  });
});
