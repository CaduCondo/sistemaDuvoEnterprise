import { describe, it, expect } from "vitest";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { secaoDeSegredos } = require("../lib/segredos.cjs");

const achado = (f: string) => ({ RuleID: "jwt", File: "a.js", StartLine: 1, Commit: "abcdef123", Fingerprint: f });

describe("seção de segredos", () => {
  it("passa sem nenhum achado", () => {
    expect(secaoDeSegredos({ atuais: [], historico: [] }).status).toBe("passou");
  });
  it("só histórico antigo = aviso, não barra", () => {
    const s = secaoDeSegredos({ atuais: [], historico: [achado("1")] });
    expect(s.status).toBe("aviso");
    expect(s.numeros.falhas).toBe(0);
  });
  it("segredo nos arquivos atuais barra e não conta duas vezes", () => {
    const s = secaoDeSegredos({ atuais: [achado("1")], historico: [achado("1"), achado("2")] });
    expect(s.status).toBe("falhou");
    expect(s.numeros).toMatchObject({ falhas: 1, avisos: 1 });
  });
});
