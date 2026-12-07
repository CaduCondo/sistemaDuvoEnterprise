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

module.exports = { MAXIMO, adicionarRodada, rodadaParaGuardar, compararCenarios, variacaoPercentual };
