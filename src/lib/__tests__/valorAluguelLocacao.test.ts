import { describe, expect, test } from "vitest";
import { locacaoEncerrada, valorBaseDoAluguel } from "../valorAluguelLocacao";

// Issue #173 (Cadu, 09/dez/2026): LEMOS APTO 05 encerrada com aluguel 1.500,00 aparecia com 1.600,00
// (valor atual do imóvel) ao abrir a locação.
const imovel = { id: "imovel-1", value: 1600 };

describe("valor do aluguel na tela de Locação", () => {
  test("locação encerrada usa o valor gravado nela, não o valor atual do imóvel", () => {
    expect(valorBaseDoAluguel({ propertyId: "imovel-1", status: "ended", monthlyRent: 1500 }, imovel)).toBe(1500);
  });

  test("status antigo 'terminated' também é encerrada", () => {
    expect(valorBaseDoAluguel({ propertyId: "imovel-1", status: "terminated", monthlyRent: 1500 }, imovel)).toBe(1500);
    expect(locacaoEncerrada({ status: "terminated" })).toBe(true);
  });

  test("locação ativa segue o valor do imóvel (caminho do reajuste)", () => {
    expect(valorBaseDoAluguel({ propertyId: "imovel-1", status: "active", monthlyRent: 1500 }, imovel)).toBe(1600);
    expect(locacaoEncerrada({ status: "active" })).toBe(false);
  });

  test("locação nova usa o valor do imóvel", () => {
    expect(valorBaseDoAluguel(undefined, imovel)).toBe(1600);
    expect(valorBaseDoAluguel(null, { id: "x", monthlyRent: 900 })).toBe(900);
  });

  test("encerrada sem valor gravado cai no valor do imóvel (não mostra zero)", () => {
    expect(valorBaseDoAluguel({ propertyId: "imovel-1", status: "ended", monthlyRent: 0 }, imovel)).toBe(1600);
  });

  test("encerrada, mas com outro imóvel escolhido, usa o valor desse outro imóvel", () => {
    expect(valorBaseDoAluguel({ propertyId: "outro", status: "ended", monthlyRent: 1500 }, imovel)).toBe(1600);
  });
});
