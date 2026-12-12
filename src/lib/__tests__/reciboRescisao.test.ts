import { describe, expect, test } from "vitest";
import { ehRecebimentoDeRescisao, itensDoReciboDeRescisao, quemPagaNaRescisao, dataDeInicioDaLocacao, idDoLocalDoImovel, montarEnderecoDoImovel } from "../reciboRescisao";

// Issue #86: o recibo do Recebimento de Rescisão precisa ter o layout próprio (cada parte do
// valor). A decisão "é rescisão?" vem do TIPO gravado (payment_kind), nunca do texto do
// detalhamento: o texto "Caução Corrigido p/ Devolução" do Fim de Contrato não bate com
// "Devolução de Caução" e o recibo caía no modelo de aluguel.
describe("ehRecebimentoDeRescisao (#86)", () => {
  test("payment_kind 'termination' é rescisão, mesmo com texto que o código antigo não reconhecia", () => {
    const breakdown = [{ description: "Caução Corrigido p/ Devolução", amount: 3000, type: "deduction" }];
    expect(ehRecebimentoDeRescisao("termination", breakdown)).toBe(true);
  });

  test("aluguel comum NÃO é rescisão", () => {
    expect(ehRecebimentoDeRescisao("rent", [{ description: "Aluguel", amount: 1500, type: "addition" }])).toBe(false);
    expect(ehRecebimentoDeRescisao(undefined, [{ description: "Aluguel", amount: 1500, type: "addition" }])).toBe(false);
    expect(ehRecebimentoDeRescisao(null, null)).toBe(false);
  });

  test("recebimento de acordo não é rescisão", () => {
    expect(ehRecebimentoDeRescisao("agreement", [{ description: "Parcela do acordo", amount: 500, type: "addition" }])).toBe(false);
  });

  test("recebimento de ALUGUEL da rescisão (tipo rent, com proporcional e multa) continua reconhecido pelo texto", () => {
    const breakdown = [
      { description: "Aluguel Proporcional", amount: 1000, type: "addition" },
      { description: "Multa Rescisória", amount: 3000, type: "addition" },
    ];
    expect(ehRecebimentoDeRescisao("rent", breakdown)).toBe(true);
  });

  test("registros ANTIGOS sem payment_kind, com os textos de rescisão, continuam reconhecidos", () => {
    expect(ehRecebimentoDeRescisao(undefined, [{ description: "Multa Rescisória", amount: 3000, type: "addition" }])).toBe(true);
    expect(ehRecebimentoDeRescisao(null, [{ description: "Aluguel Proporcional", amount: 1000, type: "addition" }])).toBe(true);
    expect(ehRecebimentoDeRescisao(undefined, { terminationFee: 100 })).toBe(true);
  });
});

describe("itensDoReciboDeRescisao (#86)", () => {
  test("array: mantém só itens com valor, em valor absoluto, preservando descrição e sentido", () => {
    const itens = itensDoReciboDeRescisao([
      { description: "Aluguel Proporcional", amount: 1000, type: "addition" },
      { description: "Caução Corrigido p/ Devolução", amount: -3000, type: "deduction" },
      { description: "Despesas Adicionais", amount: 0, type: "addition" },
      { description: "Desconto", amount: "250", type: "deduction" },
    ]);
    expect(itens).toEqual([
      { description: "Aluguel Proporcional", amount: 1000, type: "addition" },
      { description: "Caução Corrigido p/ Devolução", amount: 3000, type: "deduction" },
      { description: "Desconto", amount: 250, type: "deduction" },
    ]);
  });

  test("texto JSON (string) também é aceito", () => {
    const itens = itensDoReciboDeRescisao(JSON.stringify([{ description: "Multa Rescisória", amount: 3000, type: "addition" }]));
    expect(itens).toEqual([{ description: "Multa Rescisória", amount: 3000, type: "addition" }]);
  });

  test("formato antigo (objeto) vira os itens equivalentes", () => {
    const itens = itensDoReciboDeRescisao({ proportionalRent: 800, terminationFee: 500, depositRefund: -2000, additionalExpenses: 100 });
    expect(itens).toEqual([
      { description: "Aluguel Proporcional", amount: 800, type: "addition" },
      { description: "Multa Rescisória", amount: 500, type: "addition" },
      { description: "Devolução de Caução", amount: 2000, type: "deduction" },
      { description: "Despesas Adicionais", amount: 100, type: "addition" },
    ]);
  });

  test("valor inválido ou JSON quebrado não derruba: devolve lista vazia", () => {
    expect(itensDoReciboDeRescisao("{não é json")).toEqual([]);
    expect(itensDoReciboDeRescisao(null)).toEqual([]);
    expect(itensDoReciboDeRescisao([{ description: "X", amount: "abc", type: "addition" }])).toEqual([]);
  });
});

// Issue #190: recibo da rescisão diz QUEM pagou a quem, mostra o endereço
// (com o complemento do imóvel) e a data de início da locação, venha o dado
// da tela de Recebimentos (camelCase) ou direto do banco (snake_case).
describe("quemPagaNaRescisao (#190)", () => {
  test("total positivo: o inquilino paga a imobiliária", () => {
    expect(quemPagaNaRescisao(1500, 1500)).toBe("inquilino");
  });
  test("total negativo: a imobiliária devolve ao inquilino (pago gravado sem sinal)", () => {
    expect(quemPagaNaRescisao(6154.68, -6154.68)).toBe("imobiliaria");
  });
  test("pago já com sinal negativo também é devolução", () => {
    expect(quemPagaNaRescisao(-100, 0)).toBe("imobiliaria");
  });
});

describe("dataDeInicioDaLocacao (#190)", () => {
  test("lê start_date (registro do banco) e startDate (tela)", () => {
    expect(dataDeInicioDaLocacao({ start_date: "2025-01-31" })).toBe("2025-01-31");
    expect(dataDeInicioDaLocacao({ startDate: "2025-02-01" })).toBe("2025-02-01");
    expect(dataDeInicioDaLocacao(null)).toBeNull();
  });
});

describe("idDoLocalDoImovel (#190)", () => {
  test("lê locationId, location_id ou o local embutido", () => {
    expect(idDoLocalDoImovel({ locationId: "a" })).toBe("a");
    expect(idDoLocalDoImovel({ location_id: "b" })).toBe("b");
    expect(idDoLocalDoImovel({ locations: { id: "c" } })).toBe("c");
    expect(idDoLocalDoImovel(undefined)).toBeNull();
  });
});

describe("montarEnderecoDoImovel (#190)", () => {
  const local = { street: "Rua Armando Barreto", number: "132", neighborhood: "Jardim Colombo", city: "São Paulo", state: "SP", zip_code: "05628-060" };
  test("rua, número, complemento do imóvel, bairro, cidade, UF e CEP", () => {
    expect(montarEnderecoDoImovel(local, "APTO 03")).toBe(
      "Rua Armando Barreto, 132, APTO 03 - Jardim Colombo, São Paulo - SP - CEP 05628-060",
    );
  });
  test("sem complemento", () => {
    expect(montarEnderecoDoImovel({ street: "Rua X", number: "1" }, "")).toBe("Rua X, 1");
  });
  test("local sem rua não monta endereço", () => {
    expect(montarEnderecoDoImovel({ name: "JD. COLOMBO" }, "APTO 03")).toBeNull();
  });
});
