import { describe, it, expect } from "vitest";
import { cpfValido, cnpjValido, documentoValido, mascararDocumento, somenteDigitos } from "../documentoFiscal";

// Issue #154: a consulta de crédito é paga; documento errado não pode chegar ao fornecedor.
describe("documentoFiscal", () => {
  it("limpa a pontuação", () => {
    expect(somenteDigitos("529.982.247-25")).toBe("52998224725");
    expect(somenteDigitos(null)).toBe("");
  });

  it("aceita CPF válido, com ou sem pontuação", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("52998224725")).toBe(true);
  });

  it("recusa CPF com dígito errado, tamanho errado ou todos iguais", () => {
    expect(cpfValido("529.982.247-26")).toBe(false);
    expect(cpfValido("5299822472")).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cpfValido("")).toBe(false);
  });

  it("aceita CNPJ válido e recusa o inválido", () => {
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
    expect(cnpjValido("11.222.333/0001-82")).toBe(false);
    expect(cnpjValido("00.000.000/0000-00")).toBe(false);
    expect(cnpjValido("1122233300018")).toBe(false);
  });

  it("documentoValido escolhe a regra pelo tipo", () => {
    expect(documentoValido("cpf", "529.982.247-25")).toBe(true);
    expect(documentoValido("cnpj", "529.982.247-25")).toBe(false);
    expect(documentoValido("cnpj", "11.222.333/0001-81")).toBe(true);
  });

  it("mascara o documento para exibição", () => {
    expect(mascararDocumento("cpf", "52998224725")).toBe("529.***.***-25");
    expect(mascararDocumento("cnpj", "11222333000181")).toBe("11.***.***/****-81");
    expect(mascararDocumento("cpf", "123")).toBe("***");
  });
});
