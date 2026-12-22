/**
 * Histórico das últimas rodadas do CI, por ambiente (DEV e PROD separados) --
 * pedido do Cadu em 07/dez/2026 (issue #157): guardar só as ÚLTIMAS 5; ao
 * guardar a 6a, a mais antiga sai. Serve para comparar tempo total, tempo de
 * cada cenário e taxa de sucesso entre rodadas.
 *
 * Funções puras (sem rede): quem lê/grava o arquivo é o script do e-mail.
 */

const MAXIMO = 5;

/**
 * Acrescenta a rodada nova no FIM e corta as mais antigas.
 * Devolve { historico, removidas } -- `removidas` são as rodadas que saíram,
 * para o script apagar também as evidências delas no Storage.
 * Se a mesma rodada (runId) já estiver lá (re-execução do job), ela é trocada.
 */
function adicionarRodada(historico, rodada, maximo = MAXIMO) {
  const semEla = (historico || []).filter((r) => String(r.runId) !== String(rodada.runId));
  const todas = [...semEla, rodada];
  const corte = Math.max(0, todas.length - maximo);
  return { historico: todas.slice(corte), removidas: todas.slice(0, corte) };
}

/** Só o que precisa ser guardado de cada cenário: o tempo e o status. */
function rodadaParaGuardar({ runId, runNumber, data, ambiente, branch, sha, resultado, duracaoCiS, suites, cenarios }) {
  const tempos = {};
  for (const c of cenarios) tempos[c.chave] = { n: c.nome, s: Math.round(c.duracaoS * 10) / 10, st: c.status };
  return { runId, runNumber, data, ambiente, branch, sha, resultado, duracaoCiS, suites, cenarios: tempos };
}

/**
 * Compara o tempo de cada cenário de hoje com a rodada anterior e com a
 * média das rodadas guardadas (sem contar a de hoje).
 * Devolve uma lista ordenada do mais lento para o mais rápido hoje.
 */
function compararCenarios(cenariosHoje, historicoAnterior) {
  const anteriores = historicoAnterior || [];
  const ultima = anteriores[anteriores.length - 1];
  return cenariosHoje
    .map((c) => {
      const tempos = anteriores.map((r) => r.cenarios && r.cenarios[c.chave] && r.cenarios[c.chave].s).filter((v) => typeof v === "number");
      const media = tempos.length ? tempos.reduce((a, b) => a + b, 0) / tempos.length : null;
      const anterior = ultima && ultima.cenarios && ultima.cenarios[c.chave] ? ultima.cenarios[c.chave].s : null;
      return {
        chave: c.chave,
        nome: c.nome,
        status: c.status,
        hoje: c.duracaoS,
        anterior,
        media,
        diferenca: anterior === null ? null : c.duracaoS - anterior,
      };
    })
    .sort((a, b) => b.hoje - a.hoje);
}

/** Variação em % (hoje vs referência); null se não há referência. */
function variacaoPercentual(hoje, referencia) {
  if (referencia === null || referencia === undefined || referencia === 0) return null;
  return ((hoje - referencia) / referencia) * 100;
}

/**
 * TESTE DE DESEMPENHO (pedido do Cadu, 22/dez/2026): o histórico guarda o tempo
 * de cada cenário, então toda rodada é comparada com a MÉDIA das rodadas
 * anteriores guardadas. Só vira "regressão" o que passa das DUAS tolerâncias:
 * percentual (ex.: 30% mais lento) E segundos (ex.: pelo menos 2 s a mais) --
 * assim cenário de 1 s que oscila 0,5 s não gera alarme, e o ruído normal do
 * runner do GitHub não vira falso positivo. É AVISO, nunca derruba o CI.
 */
const TOLERANCIA = {
  cenario: { percentual: 30, segundos: 2 },
  suite: { percentual: 30, segundos: 20 },
  ci: { percentual: 25, segundos: 60 },
  minimoAmostras: 2, // com menos rodadas de referência não dá para dizer "mais lento"
  base: 4, // média das últimas 4 rodadas anteriores (a de hoje não entra)
};

const media = (lista) => (lista.length ? lista.reduce((a, b) => a + b, 0) / lista.length : null);

/** Classifica hoje x média: "mais lento" | "mais rápido" | "normal" | "sem base". */
function classificar(hoje, ref, tol, amostras = TOLERANCIA.minimoAmostras) {
  if (ref === null || ref === undefined || amostras < TOLERANCIA.minimoAmostras || typeof hoje !== "number") return { situacao: "sem base", media: ref ?? null, diferenca: null, percentual: null };
  const diferenca = hoje - ref;
  const percentual = ref > 0 ? (diferenca / ref) * 100 : null;
  const passou = percentual !== null && Math.abs(percentual) >= tol.percentual && Math.abs(diferenca) >= tol.segundos;
  const situacao = !passou ? "normal" : diferenca > 0 ? "mais lento" : "mais rápido";
  return { situacao, media: ref, diferenca, percentual };
}

/**
 * Avalia a rodada de hoje contra o histórico (sem a de hoje).
 * Cenário que falhou hoje não entra (o tempo até o erro não diz nada de desempenho);
 * rodadas antigas em que o cenário falhou também não entram na média.
 */
function avaliarDesempenho({ cenarios, historicoAnterior, duracaoCiS, suites }) {
  const base = (historicoAnterior || []).slice(-TOLERANCIA.base);
  const porCenario = [];
  for (const c of cenarios || []) {
    if (c.status !== "passou") continue;
    const tempos = base.map((r) => r.cenarios && r.cenarios[c.chave]).filter((x) => x && x.st === "passou" && typeof x.s === "number").map((x) => x.s);
    porCenario.push({ chave: c.chave, nome: c.nome, hoje: c.duracaoS, amostras: tempos.length, ...classificar(c.duracaoS, media(tempos), TOLERANCIA.cenario, tempos.length) });
  }
  // Runner do GitHub mais lento/rápido que o normal desacelera TODOS os cenários juntos: tira esse
  // fator geral (mediana de hoje/média) antes de acusar um cenário -- só quem piorou MAIS que os outros conta.
  const razoes = porCenario.filter((c) => c.media > 0).map((c) => c.hoje / c.media).sort((a, b) => a - b);
  const fator = razoes.length >= 10 ? razoes[Math.floor(razoes.length / 2)] : 1;
  if (fator !== 1) {
    for (const c of porCenario) {
      if (c.situacao === "sem base" || c.media == null) continue;
      Object.assign(c, classificar(c.hoje, c.media * fator, TOLERANCIA.cenario, c.amostras), { media: c.media });
      c.diferenca = c.hoje - c.media * fator;
      c.percentual = (c.diferenca / (c.media * fator)) * 100;
    }
  }
  const regressoes = porCenario.filter((c) => c.situacao === "mais lento").sort((a, b) => b.diferenca - a.diferenca);
  const melhoras = porCenario.filter((c) => c.situacao === "mais rápido").sort((a, b) => a.diferenca - b.diferenca);

  // Tempo do CI: vale qualquer rodada (cenário que falha não encurta a rodada de forma relevante)
  const temposCi = base.filter((r) => typeof r.duracaoCiS === "number").map((r) => r.duracaoCiS);
  const total = { hoje: duracaoCiS ?? null, amostras: temposCi.length, ...classificar(duracaoCiS, media(temposCi), TOLERANCIA.ci, temposCi.length) };

  const listaSuites = Object.entries(suites || {}).map(([id, s]) => {
    const t = base.map((r) => r.suites && r.suites[id] && r.suites[id].duracaoS).filter((v) => typeof v === "number");
    return { id, hoje: s.duracaoS, amostras: t.length, ...classificar(s.duracaoS, media(t), TOLERANCIA.suite, t.length) };
  });
  const comBase = porCenario.filter((c) => c.situacao !== "sem base").length;
  return { fatorGeral: fator, total, suites: listaSuites, regressoes, melhoras, avaliados: comBase, semBase: porCenario.length - comBase, tolerancia: TOLERANCIA };
}

/** Texto curto "+12 s (+45%)" para relatório em texto/markdown. */
function textoDiferenca(c) {
  if (c.diferenca === null || c.diferenca === undefined) return "sem base";
  const sinal = c.diferenca >= 0 ? "+" : "−";
  return `${sinal}${Math.abs(c.diferenca).toFixed(1)} s (${sinal}${Math.abs(c.percentual).toFixed(0)}%)`;
}

/** Resumo em markdown (aba Summary do Actions e relatório de TODA rodada, passou ou falhou). */
function resumoDesempenho(av) {
  const l = ["### ⏱️ Desempenho (tempo × média das rodadas anteriores)"];
  const t = av.total;
  const ic = { "mais lento": "🐢", "mais rápido": "⚡", normal: "✅", "sem base": "➖" };
  l.push(`- ${ic[t.situacao]} **Tempo do CI:** ${t.hoje == null ? "?" : Math.round(t.hoje) + " s"}${t.media == null ? "" : ` (média ${Math.round(t.media)} s, ${textoDiferenca(t)})`} — ${t.situacao}`);
  for (const s of av.suites) l.push(`- ${ic[s.situacao]} **${s.id}:** ${Math.round(s.hoje)} s${s.media == null ? "" : ` (média ${Math.round(s.media)} s, ${textoDiferenca(s)})`} — ${s.situacao}`);
  if (av.fatorGeral && Math.abs(av.fatorGeral - 1) >= 0.05) l.push(`- ℹ️ Servidor ${av.fatorGeral > 1 ? "mais lento" : "mais rápido"} que o normal nesta rodada (${((av.fatorGeral - 1) * 100).toFixed(0)}% em todos os cenários): a comparação já desconta isso.`);
  if (av.regressoes.length) {
    l.push("", `**🐢 Regressão de desempenho (${av.regressoes.length}):** mais de ${av.tolerancia.cenario.percentual}% e ${av.tolerancia.cenario.segundos} s mais lentos que a média.`);
    for (const c of av.regressoes.slice(0, 10)) l.push(`- ${c.nome}: ${c.hoje.toFixed(1)} s (média ${c.media.toFixed(1)} s, ${textoDiferenca(c)})`);
  } else if (av.avaliados) l.push("", `✅ Nenhum cenário ficou mais lento que a tolerância (${av.avaliados} comparados).`);
  if (av.melhoras.length) l.push("", `⚡ ${av.melhoras.length} cenário(s) ficaram mais rápidos que a média.`);
  if (av.semBase) l.push("", `_${av.semBase} cenário(s) ainda sem base de comparação (precisam de ${TOLERANCIA.minimoAmostras}+ rodadas anteriores)._`);
  return l.join("\n");
}

module.exports = { MAXIMO, TOLERANCIA, adicionarRodada, rodadaParaGuardar, compararCenarios, variacaoPercentual, classificar, avaliarDesempenho, textoDiferenca, resumoDesempenho };
