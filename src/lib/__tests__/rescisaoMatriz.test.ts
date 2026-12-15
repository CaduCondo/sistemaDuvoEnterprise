import { describe, expect, test } from "vitest";
import { acaoNoRecebimentoDoMes, diasDoProporcional, montarRescisao, totalDaRescisao, baseDasTaxasDaRescisao } from "../rescisaoUnica";
import { calcularMulta12Meses, calcularMultaContratoCompleto } from "../multaRescisoria";
import { frasesDoReciboDeRescisao, itensDoReciboDeRescisao, quemPagaNaRescisao } from "../reciboRescisao";
import { valorPagoComSinal } from "../valorPago";
import { calcularValoresDoPagamento } from "../calculoPagamento";

/**
 * MATRIZ DA RESCISÃO (pedido do CaDu, 15/dez/2026).
 *
 * Cruza TODAS as variações da rescisão: saída antes / no dia / depois do
 * vencimento, sem multa / multa de 12 meses / multa de contrato completo,
 * com e sem garagem, total positivo (o inquilino nos paga) e total negativo
 * (nós pagamos o inquilino), e confere o que o recibo diz em cada caso.
 *
 * Todos os números esperados foram calculados À MÃO (comentados ao lado) e
 * escritos como literais -- nada aqui recalcula com a própria regra testada.
 * Aluguel 3.000,00, vaga 300,00, vencimento dia 15 (valor do dia = valor/30:
 * aluguel 100/dia, vaga 10/dia).
 */

const ALUGUEL = 3000;
const VAGA = 300;
const VENC = 15;

// ---- Saídas: dias contados de calendário, do último vencimento até a saída ----
const SAIDAS = [
  { nome: "antes (09/11)", saida: "2026-11-09", situacao: "antes", dias: 25, acao: "apagar" },
  { nome: "antes (10/11)", saida: "2026-11-10", situacao: "antes", dias: 26, acao: "apagar" },
  { nome: "antes, 1º do mês (01/11)", saida: "2026-11-01", situacao: "antes", dias: 17, acao: "apagar" },
  { nome: "no dia do vencimento (15/11)", saida: "2026-11-15", situacao: "no_dia", dias: 0, acao: "manter" },
  { nome: "depois, 1 dia (16/11)", saida: "2026-11-16", situacao: "depois", dias: 1, acao: "manter" },
  { nome: "depois (27/11)", saida: "2026-11-27", situacao: "depois", dias: 12, acao: "manter" },
  { nome: "depois, fim do mês (30/11)", saida: "2026-11-30", situacao: "depois", dias: 15, acao: "manter" },
] as const;

// ---- Multas: valor esperado para a MESMA saída 10/11/2026 ----
// Contrato A (12 meses de cláusula): início 01/06/2026 -> aniversário 01/06/2027.
//   Saída 10/11/2026: faltam 6 meses inteiros -> (3 x 3000 / 12) x 6 = 750 x 6 = 4.500,00
// Contrato B (24 meses): 01/06/2026 a 31/05/2028. Faltam 18 meses inteiros (10/11/26 -> 31/05/28).
//   (3 x 3000 / 24) x 18 = 375 x 18 = 6.750,00
const MULTAS = {
  nenhuma: 0,
  "12 meses": 4500,
  "contrato completo": 6750,
} as const;

describe("multas da rescisão (valores à mão)", () => {
  test("12 meses: início 01/06/2026, saída 10/11/2026, aluguel 3000 -> 6 meses = 4.500,00", () => {
    expect(calcularMulta12Meses({ inicio: "2026-06-01", saida: "2026-11-10", aluguel: ALUGUEL })).toEqual({ isento: false, meses: 6, valor: MULTAS["12 meses"] });
  });
  test("contrato completo: 24 meses, saída 10/11/2026 -> 18 meses = 6.750,00", () => {
    expect(calcularMultaContratoCompleto({ inicio: "2026-06-01", fim: "2028-05-31", saida: "2026-11-10", aluguel: ALUGUEL })).toEqual({
      meses: 18,
      mesesDoContrato: 24,
      valor: MULTAS["contrato completo"],
    });
  });
  test("contrato completo: saindo no fim do contrato ou depois não há multa", () => {
    expect(calcularMultaContratoCompleto({ inicio: "2026-06-01", fim: "2028-05-31", saida: "2028-05-31", aluguel: ALUGUEL }).valor).toBe(0);
    expect(calcularMultaContratoCompleto({ inicio: "2026-06-01", fim: "2028-05-31", saida: "2028-08-01", aluguel: ALUGUEL }).valor).toBe(0);
  });
  test("contrato completo: falta menos de 1 mês inteiro -> 0 (a conta usa meses inteiros)", () => {
    expect(calcularMultaContratoCompleto({ inicio: "2026-06-01", fim: "2028-05-31", saida: "2028-05-10", aluguel: ALUGUEL }).valor).toBe(0);
  });
  test("contrato completo: contrato de 6 meses, faltando 2 -> (9000/6) x 2 = 3.000,00", () => {
    // 01/06/2026 a 30/11/2026: 6 meses. Saída 30/09/2026 -> faltam 2 meses.
    expect(calcularMultaContratoCompleto({ inicio: "2026-06-01", fim: "2026-11-30", saida: "2026-09-30", aluguel: ALUGUEL })).toEqual({ meses: 2, mesesDoContrato: 6, valor: 3000 });
  });
  test("12 meses: só é isento com 12 meses completos (#182)", () => {
    expect(calcularMulta12Meses({ inicio: "2026-06-01", saida: "2027-06-01", aluguel: ALUGUEL }).isento).toBe(true);
    expect(calcularMulta12Meses({ inicio: "2026-06-01", saida: "2027-05-31", aluguel: ALUGUEL })).toEqual({ isento: false, meses: 1, valor: 750 });
  });
});

describe("dias do proporcional: cada saída", () => {
  test.each(SAIDAS)("$nome -> $situacao, $dias dia(s)", ({ saida, situacao, dias }) => {
    const d = diasDoProporcional(saida, VENC);
    expect(d.situacao).toBe(situacao);
    expect(d.dias).toBe(dias);
    expect(d.fim).toBe(saida);
  });
  test("vencimento dia 31 em fevereiro/2027 (dia 28 é o vencimento): saída 27/02 = 27 dias desde 31/01", () => {
    expect(diasDoProporcional("2027-02-27", 31)).toMatchObject({ situacao: "antes", dias: 27, inicio: "2027-01-31" });
    expect(diasDoProporcional("2027-02-28", 31)).toMatchObject({ situacao: "no_dia", dias: 0 });
  });
  test("virada de ano: vencimento 10, saída 05/01/2027 -> 26 dias desde 10/12/2026", () => {
    expect(diasDoProporcional("2027-01-05", 10)).toMatchObject({ dias: 26, inicio: "2026-12-10" });
  });
  test("ano bissexto: vencimento 15, saída 10/03/2028 -> 24 dias desde 15/02/2028 (29 dias em fevereiro)", () => {
    // 15/02 -> 10/03 em 2028 = 14 (até 29/02) + 10 = 24
    expect(diasDoProporcional("2028-03-10", 15).dias).toBe(24);
  });
  test("a ação sobre o recebimento do mês acompanha a situação", () => {
    expect(acaoNoRecebimentoDoMes("antes", "pending")).toBe("apagar");
    expect(acaoNoRecebimentoDoMes("antes", "paid")).toBe("manter_com_credito");
    expect(acaoNoRecebimentoDoMes("no_dia", "pending")).toBe("manter");
    expect(acaoNoRecebimentoDoMes("depois", "paid")).toBe("manter");
  });
});

// ---- Proporcional (aluguel/dia = 100; vaga/dia = 10) ----
describe("matriz: saída x garagem x multa x sinal do total", () => {
  const casos: Array<{ saida: (typeof SAIDAS)[number]; garagem: boolean; multa: keyof typeof MULTAS; caucao: number; label: string }> = [];
  for (const saida of SAIDAS)
    for (const garagem of [false, true])
      for (const multa of Object.keys(MULTAS) as Array<keyof typeof MULTAS>)
        for (const caucao of [0, 20000]) // 0 = inquilino paga | 20.000 = devolução (nós pagamos)
          casos.push({ saida, garagem, multa, caucao, label: `${saida.nome} | ${garagem ? "com" : "sem"} garagem | multa ${multa} | ${caucao ? "caução 20.000 (devolução)" : "sem caução (inquilino paga)"}` });

  test.each(casos)("$label", ({ saida, garagem, multa, caucao }) => {
    const vaga = garagem ? VAGA : 0;
    const r = montarRescisao({
      caucaoCorrigido: caucao,
      despesasAdicionais: 0,
      aluguelMensal: ALUGUEL,
      garagemMensal: vaga,
      diaVencimento: VENC,
      dataSaida: saida.saida,
      multa: MULTAS[multa],
      desconto: 0,
      acao: saida.acao,
    });

    // Proporcional à mão: dias x 100 (aluguel) e dias x 10 (vaga).
    const aluguelEsperado = saida.dias * 100;
    const vagaEsperada = garagem ? saida.dias * 10 : 0;
    expect(r.dias.dias).toBe(saida.dias);
    expect(r.aluguelProporcional).toBe(aluguelEsperado);
    expect(r.garagemProporcional).toBe(vagaEsperada);
    expect(r.multa).toBe(MULTAS[multa]);

    // Base das taxas = proporcional + vaga + multa (caução não entra).
    const baseEsperada = aluguelEsperado + vagaEsperada + MULTAS[multa];
    expect(r.baseDasTaxas).toBe(baseEsperada);

    // Total = base - caução devolvida.
    const totalEsperado = baseEsperada - caucao;
    expect(r.total).toBe(totalEsperado);
    expect(r.caucao).toBe(caucao ? -caucao : 0);

    // Coerência: o total é a soma das linhas gravadas e bate com as colunas.
    const somaDasLinhas = Math.round(r.breakdown.reduce((s, l) => s + l.amount, 0) * 100) / 100;
    expect(somaDasLinhas).toBe(r.total);
    expect(totalDaRescisao({ caucao: r.caucao, despesas: r.despesas, baseDasTaxas: r.baseDasTaxas, desconto: r.desconto })).toBe(r.total);
    expect(
      baseDasTaxasDaRescisao({
        payment_kind: "termination",
        termination_proportional_rent: r.aluguelProporcional,
        termination_proportional_garage: r.garagemProporcional,
        termination_penalty: r.multa,
      })
    ).toBe(baseEsperada);

    // Linhas que aparecem: proporcional só com dias > 0; vaga só com garagem; multa só se houver.
    const nomes = r.breakdown.map((l) => l.description);
    expect(nomes.some((n) => n.startsWith("Aluguel - Valor Proporcional"))).toBe(saida.dias > 0);
    expect(nomes.some((n) => n.startsWith("Vaga Garagem"))).toBe(garagem && saida.dias > 0);
    expect(nomes.includes("Multa Rescisória")).toBe(MULTAS[multa] > 0);

    // ---- Recibo ----
    const pago = Math.abs(r.total); // gravado SEM sinal
    const quem = quemPagaNaRescisao(pago, r.total);
    const frases = frasesDoReciboDeRescisao(quem);
    if (r.total >= 0) {
      expect(quem).toBe("inquilino");
      expect(frases.antesDoNome).toBe("Recebi de ");
      expect(frases.rotuloDoTotal).toBe("Total Recebido:");
      expect(valorPagoComSinal(pago, r.total)).toBe(totalEsperado);
    } else {
      expect(quem).toBe("imobiliaria");
      expect(frases.antesDoNome).toBe("Paguei ao(à) locatário(a) ");
      expect(frases.depoisDoNome).toContain("declara ter recebido");
      expect(frases.rotuloDoTotal).toBe("Total Pago ao Locatário:");
      // O histórico mostra a devolução com sinal negativo; o recibo, o valor sem sinal.
      expect(valorPagoComSinal(pago, r.total)).toBe(totalEsperado);
      expect(pago).toBe(-totalEsperado);
    }

    // Itens do recibo: valores sem sinal, o sentido fica no tipo.
    const itens = itensDoReciboDeRescisao(r.breakdown);
    for (const item of itens) expect(item.amount).toBeGreaterThan(0);
    const caucaoItem = itens.find((i) => i.description.startsWith("Caução"));
    expect(caucaoItem?.type ?? "deduction").toBe("deduction");
    expect(caucaoItem?.amount ?? 0).toBe(caucao);
  });
});

describe("casos fechados do CaDu (valores à mão)", () => {
  test("exemplo da #175: saída 10/11, caução 6.000, despesas 1.000, multa 1.000, desconto 100 -> 26 dias, total -1.240,00 (nós pagamos)", () => {
    // aluguel 2.600 + vaga 260 + multa 1.000 = 3.860; -6.000 + 1.000 + 3.860 - 100 = -1.240
    const r = montarRescisao({ caucaoCorrigido: 6000, despesasAdicionais: 1000, aluguelMensal: 3000, garagemMensal: 300, diaVencimento: 15, dataSaida: "2026-11-10", multa: 1000, desconto: 100, acao: "apagar" });
    expect(r.baseDasTaxas).toBe(3860);
    expect(r.total).toBe(-1240);
    expect(quemPagaNaRescisao(1240, r.total)).toBe("imobiliaria");
  });
  test("mesmo exemplo com caução 2.000: total +2.760,00 (o inquilino nos paga)", () => {
    // -2.000 + 1.000 + 3.860 - 100 = 2.760
    const r = montarRescisao({ caucaoCorrigido: 2000, despesasAdicionais: 1000, aluguelMensal: 3000, garagemMensal: 300, diaVencimento: 15, dataSaida: "2026-11-10", multa: 1000, desconto: 100, acao: "apagar" });
    expect(r.total).toBe(2760);
    expect(quemPagaNaRescisao(2760, r.total)).toBe("inquilino");
  });
  test("total exatamente zero: ninguém paga; o recibo usa o texto de recebimento", () => {
    const r = montarRescisao({ caucaoCorrigido: 2600, despesasAdicionais: 0, aluguelMensal: 3000, garagemMensal: 0, diaVencimento: 15, dataSaida: "2026-11-10", multa: 0, desconto: 0, acao: "apagar" });
    expect(r.total).toBe(0);
    expect(quemPagaNaRescisao(0, 0)).toBe("inquilino");
  });
  test("valores quebrados (aluguel 1.234,56, 26 dias) arredondam em centavos: 1.234,56/30 x 26 = 1.069,95", () => {
    // 1234.56 / 30 = 41.152 ; x 26 = 1069.952 -> 1069,95
    const r = montarRescisao({ caucaoCorrigido: 0, despesasAdicionais: 0, aluguelMensal: 1234.56, garagemMensal: 0, diaVencimento: 15, dataSaida: "2026-11-10", multa: 0, desconto: 0, acao: "apagar" });
    expect(r.aluguelProporcional).toBe(1069.95);
  });
});

describe("mês já pago, saída antes do vencimento (crédito)", () => {
  test("sem garagem, 26 dias: crédito = 2.600 - 3.000 = -400,00 (reduz o que o inquilino paga)", () => {
    const r = montarRescisao({ caucaoCorrigido: 0, despesasAdicionais: 0, aluguelMensal: 3000, garagemMensal: 0, diaVencimento: 15, dataSaida: "2026-11-10", multa: 0, desconto: 0, acao: "manter_com_credito" });
    expect(r.aluguelProporcional).toBe(-400);
    expect(r.total).toBe(-400);
    expect(quemPagaNaRescisao(400, r.total)).toBe("imobiliaria");
  });
  test("com garagem e multa 12 meses: -400 + -40 + 4.500 = 4.060,00 (inquilino paga)", () => {
    const r = montarRescisao({ caucaoCorrigido: 0, despesasAdicionais: 0, aluguelMensal: 3000, garagemMensal: 300, diaVencimento: 15, dataSaida: "2026-11-10", multa: 4500, desconto: 0, acao: "manter_com_credito" });
    expect(r.garagemProporcional).toBe(-40);
    expect(r.total).toBe(4060);
  });
});

describe("multa e juros por atraso na rescisão: entram sempre, inclusive na devolução (decisão 13/dez/2026)", () => {
  test("devolução (total negativo) paga 10 dias depois: a base é o valor sem sinal e a multa/juros são positivos", () => {
    const r = montarRescisao({ caucaoCorrigido: 20000, despesasAdicionais: 0, aluguelMensal: 3000, garagemMensal: 0, diaVencimento: 15, dataSaida: "2026-11-10", multa: 0, desconto: 0, acao: "apagar" });
    // total = 2.600 - 20.000 = -17.400 ; base = 17.400 ; multa 2% = 348 ; juros 0,1% x 10 dias = 174
    expect(r.total).toBe(-17400);
    const c = calcularValoresDoPagamento({
      payment: { due_date: "2026-11-10", breakdown: r.breakdown, payment_kind: "termination", expected_amount: r.total, paid_amount: 0, status: "pending" },
      paymentDate: "2026-11-20",
      rentalValue: 3000,
      garageValue: 0,
      isTerminationPayment: true,
      originalBreakdown: r.breakdown,
      removeLateFee: false,
      removeInterest: false,
      lateFeePercentage: 2,
      interestRatePercentage: 0.1,
    });
    expect(c.diasAtraso).toBe(10);
    expect(c.multa).toBe(348);
    expect(c.juros).toBe(174);
  });
});
