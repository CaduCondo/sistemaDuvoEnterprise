import { describe, it, expect } from "vitest";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { lerRelatorio, resumir } = require("../lib/relatorioCucumber.cjs");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { adicionarRodada, compararCenarios, variacaoPercentual, avaliarDesempenho, resumoDesempenho } = require("../lib/historico.cjs");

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

describe("evidência no passo de validação e relatório em lista (#159)", () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { montarPagina } = require("../lib/email.cjs");

  it("a imagem anexada pelo AfterStep (vem no próprio passo) fica nesse passo, não no anterior", () => {
    const img = { mime_type: "image/jpeg", data: b64("ficha") };
    const [c] = lerRelatorio(
      [{ name: "F", uri: "f", elements: [cenario("X", 1, [passo("passed", "crio a locação"), passo("passed", "vencimento"), passo("passed", "status pending", { embeddings: [img] })])] }],
      "completo"
    );
    expect(c.evidencias[0].passo).toBe(2);
  });

  it("a imagem de um gancho escondido fica no passo visível anterior", () => {
    const img = { mime_type: "image/jpeg", data: b64("foto") };
    const legenda = { mime_type: "text/plain", data: b64("📷 Evidência do passo: a parcela 1 tem valor 1200.00") };
    const before = { keyword: "Before", hidden: true, result: { status: "passed", duration: 1 } };
    const afterStep = { keyword: "After", hidden: true, result: { status: "passed", duration: 1 }, embeddings: [img, legenda] };
    const after = { keyword: "After", hidden: true, result: { status: "passed", duration: 1 } };
    const [c] = lerRelatorio(
      [{ name: "F", uri: "f", elements: [cenario("X", 1, [before, passo("passed", "crio a locação"), passo("passed", "a parcela 1 tem valor 1200.00"), afterStep, after])] }],
      "completo"
    );
    expect(c.passos).toHaveLength(2);
    expect(c.evidencias).toHaveLength(1);
    expect(c.evidencias[0].passo).toBe(1);
  });


  it("vídeo é do cenário inteiro, não de um passo", () => {
    const after = { keyword: "After", hidden: true, result: { status: "passed", duration: 1 }, embeddings: [{ mime_type: "video/webm", data: b64("v") }] };
    const [c] = lerRelatorio([{ name: "F", uri: "f", elements: [cenario("X", 1, [passo("failed"), after])] }], "smoke");
    expect(c.evidencias[0].passo).toBeNull();
  });

  it("a página é uma lista: título > passos > evidência só no passo de validação", () => {
    const html = montarPagina({
      ambiente: "DEV", passou: true, branch: "develop", sha: "abcdef1234", runNumber: 9, runUrl: "u", repoUrl: "r", dataHora: "hoje",
      rodadas: [], historico: [], historicoAnterior: [], comparacao: [], commits: [], issues: [], duracaoCiS: 100,
      cenarios: [{
        chave: "f:1", nome: "Criar locação com caução à vista", feature: "Cauções", status: "passou", rodada: "completo", duracaoS: 4,
        passos: [
          { palavra: "Quando", texto: "crio uma locação", status: "passed", tabela: [] },
          { palavra: "Então", texto: "a parcela 1 tem valor 1200.00", status: "passed", tabela: [] },
        ],
        evidenciaUrls: [{ tipo: "imagem", url: "https://x/ok-001-0.jpg", passo: 1 }],
      }],
    });
    // o cenário vem fechado (só o título) e a imagem só carrega quando aberta
    expect(html).toMatch(/<details[^>]*>\s*<summary[^>]*>✅ Criar locação com caução à vista/);
    expect(html).toContain('loading="lazy"');
    const iPasso = html.indexOf("a parcela 1 tem valor 1200.00");
    const iFoto = html.indexOf("https://x/ok-001-0.jpg");
    expect(iFoto).toBeGreaterThan(iPasso);
    expect(html.slice(html.indexOf("crio uma locação") - 200, html.indexOf("crio uma locação"))).not.toContain("📷");
  });
});

describe("teste de desempenho: tempo de hoje x média das rodadas anteriores", () => {
  const rod = (s: number, st = "passou", ci = 100) => ({ runId: s, resultado: "PASSOU", duracaoCiS: ci, suites: { smoke: { duracaoS: 60 } }, cenarios: { "f:1": { s, st } } });
  const hoje = (s: number, status = "passou") => ({ cenarios: [{ chave: "f:1", nome: "Recebe aluguel", status, duracaoS: s }], duracaoCiS: 100, suites: { smoke: { duracaoS: 60 } } });

  it("marca regressão só quando passa da tolerância em % E em segundos", () => {
    const ant = [rod(10), rod(10), rod(10)];
    expect(avaliarDesempenho({ ...hoje(14), historicoAnterior: ant }).regressoes).toHaveLength(1); // +40% e +4 s
    expect(avaliarDesempenho({ ...hoje(11), historicoAnterior: ant }).regressoes).toHaveLength(0); // +10%: ruído
    const curtos = [rod(1), rod(1)];
    expect(avaliarDesempenho({ ...hoje(2), historicoAnterior: curtos }).regressoes).toHaveLength(0); // +100% mas só 1 s
  });

  it("marca quem ficou mais rápido", () => {
    const av = avaliarDesempenho({ ...hoje(5), historicoAnterior: [rod(10), rod(10)] });
    expect(av.melhoras).toHaveLength(1);
    expect(av.regressoes).toHaveLength(0);
  });

  it("sem rodadas suficientes não acusa nada (sem base)", () => {
    const av = avaliarDesempenho({ ...hoje(50), historicoAnterior: [rod(10)] });
    expect(av.regressoes).toHaveLength(0);
    expect(av.semBase).toBe(1);
  });

  it("ignora cenário que falhou hoje e rodadas em que ele falhou", () => {
    expect(avaliarDesempenho({ ...hoje(60, "falhou"), historicoAnterior: [rod(10), rod(10)] }).avaliados).toBe(0);
    const av = avaliarDesempenho({ ...hoje(14), historicoAnterior: [rod(10), rod(10), rod(99, "falhou")] });
    expect(av.regressoes[0].media).toBe(10); // a rodada que falhou não entra na média
  });

  it("só olha as últimas 4 rodadas e avalia o tempo total do CI", () => {
    const antigas = [rod(100), rod(100), rod(10), rod(10), rod(10), rod(10)];
    expect(avaliarDesempenho({ ...hoje(10), historicoAnterior: antigas }).regressoes).toHaveLength(0);
    const av = avaliarDesempenho({ ...hoje(10), duracaoCiS: 200, historicoAnterior: [rod(10), rod(10)] });
    expect(av.total.situacao).toBe("mais lento"); // 100 s -> 200 s
  });

  it("o resumo em markdown cita a regressão", () => {
    const av = avaliarDesempenho({ ...hoje(14), historicoAnterior: [rod(10), rod(10)] });
    expect(resumoDesempenho(av)).toContain("Regressão de desempenho (1)");
    expect(resumoDesempenho(av)).toContain("Recebe aluguel");
  });

  it("desconta a lentidão geral do servidor: só acusa quem piorou mais que os outros", () => {
    const chaves = Array.from({ length: 12 }, (_, i) => `f:${i}`);
    const rodada = (m: number) => ({ runId: m, resultado: "PASSOU", duracaoCiS: 100, suites: {}, cenarios: Object.fromEntries(chaves.map((k) => [k, { s: 10, st: "passou" }])) });
    // servidor 40% mais lento em todos; só o f:0 foi a 30 s
    const cenarios = chaves.map((k, i) => ({ chave: k, nome: k, status: "passou", duracaoS: i === 0 ? 30 : 14 }));
    const av = avaliarDesempenho({ cenarios, historicoAnterior: [rodada(1), rodada(2)], duracaoCiS: 100, suites: {} });
    expect(av.regressoes.map((c: any) => c.chave)).toEqual(["f:0"]);
  });
});
