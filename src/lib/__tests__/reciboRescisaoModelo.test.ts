import { describe, expect, test } from "vitest";
import {
  TEXTOS_DE_DADO_FALTANDO,
  dataBR,
  dataHoraDoPagamento,
  enderecoDoRecibo,
  moedaBR,
  montarReciboDeRescisao,
  valorPorExtenso,
} from "../reciboRescisaoModelo";
import { montarRescisao } from "../rescisaoUnica";

/**
 * Recibo de Rescisão -- TODOS os campos variáveis (pedido do CaDu, 15/dez/2026:
 * "alguns dados do comprovante não estão sendo preenchidos... crie um teste que
 * valide todos os itens variáveis"). Valores calculados à mão.
 *
 * Cenário: aluguel 3.000 + vaga 300, vencimento dia 15, saída 10/11/2026
 * (26 dias: aluguel 2.600 + vaga 260 = 2.860).
 *   - POSITIVO: sem caução, multa 4.500 -> 7.360,00 (o inquilino nos paga)
 *   - NEGATIVO: caução 6.000, sem multa -> 2.860 - 6.000 = -3.140,00 (nós pagamos)
 * O MESMO recebimento chega ao recibo em dois formatos: o da TELA (camelCase)
 * e o do BANCO (snake_case). Os dois têm que dar o recibo idêntico.
 */

const local = {
  name: "JD. COLOMBO",
  street: "Rua Armando Barreto",
  number: "132",
  neighborhood: "Jardim Colombo",
  city: "São Paulo",
  state: "SP",
  zip_code: "05628-060",
};
const inquilino = { name: "MARIA DA SILVA", street: "Rua do Inquilino", number: "10", neighborhood: "Centro", city: "Santos", state: "SP", cep: "11000-000" };
const imovel = { complement: "APTO 03" };

function rescisao(caucao: number, multa: number) {
  return montarRescisao({
    caucaoCorrigido: caucao,
    despesasAdicionais: 0,
    aluguelMensal: 3000,
    garagemMensal: 300,
    diaVencimento: 15,
    dataSaida: "2026-11-10",
    multa,
    desconto: 0,
    acao: "apagar",
  });
}

/** O recebimento no formato da TELA (lista de recebimentos / histórico). */
function formatoTela(total: number, breakdown: unknown) {
  return {
    payment: {
      id: "p1",
      dueDate: "2026-11-10",
      paymentDate: "2026-11-20",
      paymentTime: "14:30",
      paidAmount: Math.abs(total),
      expectedAmount: total,
      paymentKind: "termination",
      breakdown,
      tenant: inquilino,
      property: imovel,
      rental: { startDate: "2026-01-15" },
    },
    rental: { startDate: "2026-01-15" },
    property: imovel,
    tenant: inquilino,
    locationData: local,
    assinanteNome: "DÉBORA ALVES",
  };
}

/** O MESMO recebimento no formato do BANCO (snake_case), com o registro buscado de novo. */
function formatoBanco(total: number, breakdown: unknown) {
  return {
    payment: { id: "p1", property: imovel },
    paymentFromDB: {
      id: "p1",
      due_date: "2026-11-10",
      payment_date: "2026-11-20",
      payment_time: "14:30",
      paid_amount: Math.abs(total),
      expected_amount: total,
      payment_kind: "termination",
      breakdown: JSON.stringify(breakdown), // o banco às vezes devolve a lista como texto
      discount_amount: 0,
    },
    rental: { start_date: "2026-01-15" },
    property: imovel,
    tenant: inquilino,
    locationData: local,
    assinanteNome: "DÉBORA ALVES",
  };
}

const ENDERECO = "Rua Armando Barreto, 132, APTO 03 - Jardim Colombo, São Paulo - SP - CEP 05628-060";

describe.each([
  ["formato da tela (camelCase)", formatoTela],
  ["formato do banco (snake_case)", formatoBanco],
])("Recibo de Rescisão, %s", (_nome, formato) => {
  describe("POSITIVO: o inquilino nos paga", () => {
    const r = rescisao(0, 4500);
    const recibo = montarReciboDeRescisao(formato(r.total, r.breakdown));

    test("total é 7.360,00", () => expect(r.total).toBe(7360));
    test("título e sentido", () => {
      expect(recibo.titulo).toBe("RECIBO DE RESCISÃO");
      expect(recibo.quemPaga).toBe("inquilino");
      expect(recibo.rotuloDoTotal).toBe("Total Recebido:");
    });
    test("nome, endereço com complemento e data de início da locação", () => {
      expect(recibo.inquilino).toBe("MARIA DA SILVA");
      expect(recibo.endereco).toBe(ENDERECO);
      expect(recibo.inicioDaLocacao).toBe("15/01/2026");
    });
    test("valor, valor por extenso e texto completo (Recebi de ...)", () => {
      expect(recibo.totalFormatado).toBe("R$ 7.360,00");
      expect(recibo.totalPorExtenso).toBe("sete mil e trezentos e sessenta reais");
      expect(recibo.paragrafoTexto).toBe(
        `Recebi de MARIA DA SILVA a importância de R$ 7.360,00 (sete mil e trezentos e sessenta reais), referente ao acerto de valores da rescisão do contrato de locação do imóvel situado em ${ENDERECO}, conforme valores discriminados abaixo, sendo este vinculado ao INSTRUMENTO PARTICULAR DE CONTRATO DE LOCAÇÃO PARA FIM RESIDENCIAL, assinado entre as partes em 15/01/2026.`
      );
    });
    test("linhas de valores (caução zerada não aparece)", () => {
      expect(recibo.itens).toEqual([
        { description: "Aluguel - Valor Proporcional *", amount: 2600, type: "addition" },
        { description: "Vaga Garagem - Valor Proporcional *", amount: 260, type: "addition" },
        { description: "Multa Rescisória", amount: 4500, type: "addition" },
      ]);
    });
    test("vencimento, data do pagamento e rodapé com a hora real", () => {
      expect(recibo.vencimento).toBe("10/11/2026");
      expect(recibo.dataDoPagamento).toBe("20/11/2026");
      expect(recibo.dataHoraDoRodape).toBe("SÃO PAULO, 20 DE NOVEMBRO DE 2026, 14:30");
      expect(recibo.assinante).toBe("DÉBORA ALVES");
    });
  });

  describe("NEGATIVO: nós pagamos ao inquilino", () => {
    const r = rescisao(6000, 0);
    const recibo = montarReciboDeRescisao(formato(r.total, r.breakdown));

    test("total é -3.140,00", () => expect(r.total).toBe(-3140));
    test("título e sentido mudam", () => {
      expect(recibo.titulo).toBe("RECIBO DE RESCISÃO");
      expect(recibo.quemPaga).toBe("imobiliaria");
      expect(recibo.rotuloDoTotal).toBe("Total Pago ao Locatário:");
    });
    test("valor SEM sinal e texto completo (Paguei ao(à) locatário(a) ... que declara ter recebido)", () => {
      expect(recibo.total).toBe(3140);
      expect(recibo.totalFormatado).toBe("R$ 3.140,00");
      expect(recibo.totalPorExtenso).toBe("três mil e cento e quarenta reais");
      expect(recibo.paragrafoTexto).toBe(
        `Paguei ao(à) locatário(a) MARIA DA SILVA, que declara ter recebido, a importância de R$ 3.140,00 (três mil e cento e quarenta reais), referente ao acerto de valores da rescisão do contrato de locação do imóvel situado em ${ENDERECO}, conforme valores discriminados abaixo, sendo este vinculado ao INSTRUMENTO PARTICULAR DE CONTRATO DE LOCAÇÃO PARA FIM RESIDENCIAL, assinado entre as partes em 15/01/2026.`
      );
    });
    test("linhas: a caução devolvida é dedução", () => {
      expect(recibo.itens).toEqual([
        { description: "Caução Corrigido p/ Devolução", amount: 6000, type: "deduction" },
        { description: "Aluguel - Valor Proporcional *", amount: 2600, type: "addition" },
        { description: "Vaga Garagem - Valor Proporcional *", amount: 260, type: "addition" },
      ]);
    });
    test("datas e rodapé", () => {
      expect(recibo.vencimento).toBe("10/11/2026");
      expect(recibo.dataDoPagamento).toBe("20/11/2026");
      expect(recibo.dataHoraDoRodape).toBe("SÃO PAULO, 20 DE NOVEMBRO DE 2026, 14:30");
    });
  });

  test("com todos os dados presentes, NENHUM texto de 'dado faltando' aparece (positivo e negativo)", () => {
    for (const [caucao, multa] of [[0, 4500], [6000, 0]]) {
      const r = rescisao(caucao, multa);
      const recibo = montarReciboDeRescisao(formato(r.total, r.breakdown));
      const tudo = [
        recibo.paragrafoTexto, recibo.inquilino, recibo.endereco, recibo.inicioDaLocacao,
        recibo.vencimento, recibo.dataDoPagamento, recibo.dataHoraDoRodape, recibo.rotuloDoTotal,
        ...recibo.itens.map((i) => i.description),
      ].join(" | ");
      for (const faltando of TEXTOS_DE_DADO_FALTANDO) expect(tudo).not.toContain(faltando);
      expect(tudo).not.toMatch(/undefined|NaN|null|\[object/);
    }
  });
});

test("o MESMO recebimento nos dois formatos gera o MESMO recibo (positivo e negativo)", () => {
  for (const [caucao, multa] of [[0, 4500], [6000, 0]]) {
    const r = rescisao(caucao, multa);
    expect(montarReciboDeRescisao(formatoBanco(r.total, r.breakdown))).toEqual(montarReciboDeRescisao(formatoTela(r.total, r.breakdown)));
  }
});

describe("histórico: recibo de um pagamento parcial (sem busca no banco)", () => {
  test("devolução parcial: valor pago sem sinal, esperado negativo -> texto de pagamento ao inquilino", () => {
    const r = rescisao(6000, 0);
    const base = formatoTela(r.total, r.breakdown);
    const recibo = montarReciboDeRescisao({
      ...base,
      payment: { ...base.payment, paidAmount: 1000, expectedAmount: -1000, payment_time: "09:05", paymentTime: "09:05" },
    });
    expect(recibo.quemPaga).toBe("imobiliaria");
    expect(recibo.totalFormatado).toBe("R$ 1.000,00");
    expect(recibo.totalPorExtenso).toBe("mil reais");
    expect(recibo.dataHoraDoRodape).toBe("SÃO PAULO, 20 DE NOVEMBRO DE 2026, 09:05");
  });
});

describe("desconto", () => {
  test("desconto que NÃO está na Formação de Valores entra como linha 'Desconto Aplicado'", () => {
    const base = formatoBanco(7360, rescisao(0, 4500).breakdown);
    const recibo = montarReciboDeRescisao({ ...base, paymentFromDB: { ...base.paymentFromDB, discount_amount: 100 } });
    expect(recibo.itens.at(-1)).toEqual({ description: "Desconto Aplicado", amount: 100, type: "deduction" });
  });
  test("desconto que JÁ está na Formação de Valores não duplica", () => {
    const r = montarRescisao({ caucaoCorrigido: 0, despesasAdicionais: 0, aluguelMensal: 3000, garagemMensal: 300, diaVencimento: 15, dataSaida: "2026-11-10", multa: 4500, desconto: 100, acao: "apagar" });
    const base = formatoBanco(r.total, r.breakdown);
    const recibo = montarReciboDeRescisao({ ...base, paymentFromDB: { ...base.paymentFromDB, discount_amount: 100 } });
    expect(recibo.itens.filter((i) => i.description.toLowerCase().includes("desconto"))).toEqual([
      { description: "Valor Desconto", amount: 100, type: "deduction" },
    ]);
  });
});

describe("quando o dado falta, o recibo diz claramente o que falta (não sai vazio)", () => {
  const r = rescisao(0, 4500);
  const vazio = montarReciboDeRescisao({ payment: { paid_amount: 100, expected_amount: 100, payment_kind: "termination" } });
  test("textos de dado faltando", () => {
    expect(vazio.inquilino).toBe("LOCATÁRIO NÃO INFORMADO");
    expect(vazio.endereco).toBe("IMÓVEL NÃO INFORMADO");
    expect(vazio.inicioDaLocacao).toBe("Data não informada");
    expect(vazio.vencimento).toBe("Data não informada");
    expect(vazio.dataDoPagamento).toBe("Data não informada");
    expect(vazio.dataHoraDoRodape).toBe("Data não informada");
  });
  test("sem hora gravada, o rodapé usa 12:00", () => {
    const base = formatoTela(r.total, r.breakdown);
    const recibo = montarReciboDeRescisao({ ...base, payment: { ...base.payment, paymentTime: undefined } });
    expect(recibo.dataHoraDoRodape).toBe("SÃO PAULO, 20 DE NOVEMBRO DE 2026, 12:00");
  });
});

describe("endereço", () => {
  test("local 'Outros' usa o endereço do inquilino", () => {
    expect(enderecoDoRecibo({ locationData: { name: "Outros" }, tenant: inquilino })).toBe("Rua do Inquilino, 10 - Centro, Santos - SP - CEP 11000-000");
  });
  test("local 'Outros' e inquilino sem rua", () => {
    expect(enderecoDoRecibo({ locationData: { name: "Outros" }, tenant: {} })).toBe("ENDEREÇO DO INQUILINO NÃO INFORMADO");
  });
  test("sem Local buscado: usa o texto do imóvel e encaixa o complemento depois do número", () => {
    expect(enderecoDoRecibo({ property: { location: "Rua A, 10 - Bairro, SP", complement: "APTO 2" } })).toBe("Rua A, 10, APTO 2 - Bairro, SP");
  });
  test("sem Local buscado e só o bairro: bairro - complemento", () => {
    expect(enderecoDoRecibo({ property: { location: "Parque Assunção", complement: "CASA 1" } })).toBe("Parque Assunção - CASA 1");
  });
  test("nada informado", () => {
    expect(enderecoDoRecibo({})).toBe("IMÓVEL NÃO INFORMADO");
  });
});

describe("valor por extenso (à mão)", () => {
  test.each([
    [0, "zero reais"],
    [1, "um real"],
    [2, "dois reais"],
    [10, "dez reais"],
    [100, "cem reais"],
    [101, "cento e um reais"],
    [1000, "mil reais"],
    [1100, "mil e cem reais"],
    [2860, "dois mil e oitocentos e sessenta reais"],
    [3140, "três mil e cento e quarenta reais"],
    [7360, "sete mil e trezentos e sessenta reais"],
    [12500, "doze mil e quinhentos reais"],
    [0.01, "zero reais e um centavo"],
    [1069.95, "mil e sessenta e nove reais e noventa e cinco centavos"],
    [5121.36, "cinco mil e cento e vinte e um reais e trinta e seis centavos"],
    [0.29, "zero reais e vinte e nove centavos"],
    [-3140, "três mil e cento e quarenta reais"],
  ])("%s -> %s", (v, esperado) => expect(valorPorExtenso(v)).toBe(esperado));
});

describe("formatação", () => {
  test("moeda", () => {
    expect(moedaBR(7360)).toBe("R$ 7.360,00");
    expect(moedaBR(0.5)).toBe("R$ 0,50");
    expect(moedaBR(Number.NaN)).toBe("R$ 0,00");
  });
  test("datas", () => {
    expect(dataBR("2026-01-15")).toBe("15/01/2026");
    expect(dataBR("2026-01-15T03:00:00.000Z")).toBe("15/01/2026");
    expect(dataBR("")).toBe("Data não informada");
    expect(dataBR("xx")).toBe("Data inválida");
    expect(dataHoraDoPagamento("2026-12-01", "08:00")).toBe("SÃO PAULO, 01 DE DEZEMBRO DE 2026, 08:00");
  });
});
