import { describe, it, expect } from "vitest";
import { caucaoParaMostrar } from "../caucaoDaRescisao";

// #167: a tela do Recebimento de Rescisão recalculava a poupança na hora e
// ignorava o caução gravado (LEMOS APTO 05: gravado 3.059,46, tela 3.227,36).
describe("caucaoParaMostrar (#167)", () => {
  it("rescisão: vale o caução gravado, não o recalculado", () => {
    expect(
      caucaoParaMostrar({ contratoFim: false, gravado: -3059.46, recalculado: 3227.36 })
    ).toBe(3059.46);
  });

  it("rescisão sem caução gravado (zero) continua zero", () => {
    expect(caucaoParaMostrar({ contratoFim: false, gravado: 0, recalculado: 3227.36 })).toBe(0);
  });

  it("rescisão antiga sem a coluna preenchida usa o recalculado", () => {
    expect(caucaoParaMostrar({ contratoFim: false, gravado: null, recalculado: 3227.36 })).toBe(3227.36);
  });

  it("Fim de Contrato em aberto continua recalculado na hora", () => {
    expect(caucaoParaMostrar({ contratoFim: true, gravado: 0, recalculado: 3227.36 })).toBe(3227.36);
  });

  it("sem nada recalculado usa o gravado", () => {
    expect(caucaoParaMostrar({ contratoFim: true, gravado: -100, recalculado: null })).toBe(100);
  });
});
