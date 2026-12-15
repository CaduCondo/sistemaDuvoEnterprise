import { describe, it, expect } from "vitest";
import { mascaraValor, valorDoCampo, valorParaCampo, corDoValor } from "../campoValor";

describe("mascaraValor — campo que ACEITA negativo", () => {
  it("digitar o '-' antes do número deixa negativo", () => {
    expect(mascaraValor("-12345", true)).toBe("-R$ 123,45");
  });
  it("'-' sozinho fica no campo para continuar digitando", () => {
    expect(mascaraValor("-", true)).toBe("-");
  });
  it("'-' digitado num campo que mostrava R$ 0,00 não se perde", () => {
    expect(mascaraValor("-R$ 0,00", true)).toBe("-R$ 0,00");
  });
  it("'-' digitado no fim de um valor positivo vira negativo", () => {
    expect(mascaraValor("R$ 5.121,36-", true)).toBe("-R$ 5.121,36");
  });
  it("apagar o '-' volta a ser positivo", () => {
    expect(mascaraValor("R$ 5.121,36", true)).toBe("R$ 5.121,36");
  });
  it("continuar digitando um valor negativo mantém o sinal", () => {
    expect(mascaraValor("-R$ 5.121,367", true)).toBe("-R$ 51.213,67");
  });
});

describe("mascaraValor — campo que NÃO aceita negativo (aluguel, caução...)", () => {
  it("o '-' é ignorado", () => {
    expect(mascaraValor("-12345", false)).toBe("R$ 123,45");
    expect(mascaraValor("-", false)).toBe("");
  });
});

describe("valorDoCampo — número com sinal", () => {
  it("lê negativo com milhar", () => {
    expect(valorDoCampo("-R$ 5.121,36")).toBe(-5121.36);
  });
  it("lê positivo", () => {
    expect(valorDoCampo("R$ 3.040,00")).toBe(3040);
  });
  it("vazio, só '-' e -R$ 0,00 viram 0", () => {
    expect(valorDoCampo("")).toBe(0);
    expect(valorDoCampo("-")).toBe(0);
    expect(Object.is(valorDoCampo("-R$ 0,00"), 0)).toBe(true);
  });
});

describe("valorParaCampo — preenche o campo a partir do número", () => {
  it("negativo aparece com '-' colado no R$ (o bug do Valor a Pagar da rescisão)", () => {
    expect(valorParaCampo(-5121.36, true)).toBe("-R$ 5.121,36");
  });
  it("campo que não aceita negativo mostra o valor sem sinal", () => {
    expect(valorParaCampo(-10, false)).toBe("R$ 10,00");
  });
  it("vazio vira R$ 0,00", () => {
    expect(valorParaCampo(null, true)).toBe("R$ 0,00");
  });
});

describe("corDoValor — vermelho só quando negativo", () => {
  it("negativo é vermelho; positivo e zero não", () => {
    expect(corDoValor(-1)).toBe("text-red-600");
    expect(corDoValor(1)).toBe("");
    expect(corDoValor(0)).toBe("");
  });
});
