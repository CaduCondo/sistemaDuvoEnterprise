import { describe, it, expect } from "vitest";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { lerRelatorio, resumir } = require("../lib/relatorioCucumber.cjs");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { adicionarRodada, compararCenarios, variacaoPercentual } = require("../lib/historico.cjs");

const b64 = (t: string) => Buffer.from(t, "utf8").toString("base64");

function passo(status: string, nome = "passo", extra: Record<string, unknown> = {}) {
  return { keyword: "Quando ", name: nome, result: { status, duration: 2e9 }, ...extra };
}

function cenario(nome: string, line: number, passos: unknown[]) {
  return { type: "scenario", name: nome, line, tags: [{ name: "@smoke" }], steps: passos };
}

describe("leitura do relatório do Cucumber (#157)", () => {
  it("conta passou/falhou e soma o tempo de cada cenário", () => {
    const relatorio = [
      {
        name: "Recebimentos",
        uri: "e2e/features/8.feature",
        elements: [
          cenario("Recebe aluguel", 10, [passo("passed"), passo("passed")]),
          cenario("Gera recibo", 20, [passo("passed"), passo("failed", "confiro", { result: { status: "failed", duration: 1e9, error_message: "esperava Pago" } })]),
        ],
      },
    ];
    const cenarios = lerRelatorio(relatorio, "smoke");
    expect(resumir(cenarios)).toMatchObject({ total: 2, passaram: 1, falharam: 1 });
    expect(cenarios[0].duracaoS).toBe(4);
    expect(cenarios[1].erro).toBe("esperava Pago");
    expect(cenarios[1].passos.map((p: { status: string }) => p.status)).toEqual(["passed", "failed"]);
  });

  it("pega a massa anexada pelo gancho After, que não entra na lista de passos", () => {
    const after = {
      keyword: "After",
      hidden: true,
      result: { status: "passed", duration: 0 },
      embeddings: [{ mime_type: "text/plain", data: b64('🧪 Massa usada no cenário:\n{"inquilino":"TESTE-1"}') }],
    };
    const [c] = lerRelatorio([{ name: "F", uri: "f", elements: [cenario("X", 1, [passo("failed"), after])] }], "smoke");
    expect(c.massa).toBe('{"inquilino":"TESTE-1"}');
    expect(c.passos).toHaveLength(1);
  });

  it("cenário que falhou e passou na 2a tentativa conta como passou, mas instável", () => {
    const relatorio = [
      { name: "F", uri: "f", elements: [cenario("X", 1, [passo("failed")]), cenario("X", 1, [passo("passed")])] },
    ];
    const cenarios = lerRelatorio(relatorio, "smoke");
    expect(cenarios).toHaveLength(1);
    expect(cenarios[0]).toMatchObject({ status: "passou", instavel: true, tentativas: 2 });
  });
});

describe("histórico das últimas 5 rodadas (#157)", () => {
  const rodada = (n: number) => ({ runId: n, cenarios: {} });

  it("guarda até 5 rodadas sem apagar nenhuma", () => {
    let h: unknown[] = [];
    for (let i = 1; i <= 5; i++) h = adicionarRodada(h, rodada(i)).historico;
    expect(h.map((r: any) => r.runId)).toEqual([1, 2, 3, 4, 5]);
  });

  it("ao guardar a 6a, apaga a mais antiga e avisa qual saiu", () => {
    const h = [1, 2, 3, 4, 5].map(rodada);
    const { historico, removidas } = adicionarRodada(h, rodada(6));
    expect(historico.map((r: any) => r.runId)).toEqual([2, 3, 4, 5, 6]);
    expect(removidas.map((r: any) => r.runId)).toEqual([1]);
  });

  it("a mesma rodada rodada de novo substitui a antiga, não duplica", () => {
    const { historico } = adicionarRodada([rodada(1), rodada(2)], rodada(2));
    expect(historico.map((r: any) => r.runId)).toEqual([1, 2]);
  });

  it("compara o tempo de cada cenário com a rodada anterior e com a média", () => {
    const anteriores = [
      { runId: 1, cenarios: { "f:1": { s: 10 } } },
      { runId: 2, cenarios: { "f:1": { s: 20 } } },
    ];
    const [c] = compararCenarios([{ chave: "f:1", nome: "X", status: "passou", duracaoS: 30 }], anteriores);
    expect(c).toMatchObject({ hoje: 30, anterior: 20, media: 15, diferenca: 10 });
    expect(variacaoPercentual(30, 20)).toBe(50);
    expect(variacaoPercentual(30, null)).toBeNull();
  });
});

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { assunto, ambienteDaBranch, montarEmail } = require("../lib/email.cjs");

describe("e-mail do CI (#157)", () => {
  it("assunto no formato pedido pelo Cadu, por ambiente", () => {
    expect(assunto("DEV", true)).toBe("✅ Projeto D'Uvo Enterprise - DEV - PASSOU");
    expect(assunto("DEV", false)).toBe("❌ Projeto D'Uvo Enterprise - DEV - FALHOU");
    expect(assunto("PROD", true)).toBe("✅ Projeto D'Uvo Enterprise - PROD - PASSOU");
    expect(assunto("PROD", false)).toBe("❌ Projeto D'Uvo Enterprise - PROD - FALHOU");
  });

  it("main é PROD; develop (e qualquer outra) é DEV", () => {
    expect(ambienteDaBranch("main")).toBe("PROD");
    expect(ambienteDaBranch("develop")).toBe("DEV");
  });

  it("o corpo traz o link da issue de cada falha e o link do kanban", () => {
    const html = montarEmail({
      ambiente: "DEV", passou: false, branch: "develop", sha: "abcdef1234", runNumber: 9, runUrl: "u", repoUrl: "r", dataHora: "hoje",
      rodadas: [], historico: [], historicoAnterior: [], comparacao: [], commits: [{ sha: "abcdef1234", mensagem: "fix: x" }],
      cenarios: [{ chave: "f:1", nome: "Recebe aluguel", status: "falhou", rodada: "smoke", arquivo: "f", linha: 1, duracaoS: 3 }],
      issues: [{ chave: "f:1", numero: 200, url: "https://github.com/x/issues/200", nova: true }],
      duracaoCiS: 100, linkPagina: null,
    });
    expect(html).toContain("https://github.com/x/issues/200");
    expect(html).toContain("projects/4");
    expect(html).toContain("fix: x");
  });
});
