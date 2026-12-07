/**
 * Configuração do Cucumber para a suíte "sistema completo" — a segunda
 * rodada, que roda depois do @smoke e cobre TODAS as regras que o smoke não
 * cobriu, sem repetir nenhum cenário.
 *
 * Como isso é garantido: todo cenário do repositório carrega exatamente uma
 * marca de execução — `@smoke` OU `@sistemaCompleto` — nunca as duas. Quem
 * decide qual é o número de cada arquivo em `e2e/features/`. Um cenário sem
 * nenhuma das duas está de propósito fora das duas rodadas (ver comentário
 * acima dele: ou é `@quebrado` — defeito conhecido do teste, não do sistema
 * — ou está esperando uma funcionalidade que ainda não existe).
 *
 * É o mesmo vocabulário, os mesmos step definitions e os mesmos arquivos
 * .feature do `cucumber.config.cjs` — só muda a marca filtrada.
 */
const path = require('path');

process.env.TS_NODE_PROJECT = path.join(__dirname, 'tsconfig.json');
process.env.TS_NODE_TRANSPILE_ONLY = 'true';

// Sanity (issue #157): o CI roda a 2a rodada em DOIS pedacos -- primeiro so os
// cenarios das telas mexidas no pacote (o "sanity"), depois o resto. Quem
// escolhe o pedaco e o workflow, por estas duas variaveis:
//   CUCUMBER_TAGS  -> filtro de tags (padrao: '@sistemaCompleto', tudo)
//   RELATORIO_NOME -> nome dos arquivos do relatorio (padrao: 'sistema-completo')
// Rodando na mao (npm run test:completo) nada muda: sem as variaveis, roda tudo.
const TAGS = process.env.CUCUMBER_TAGS || '@sistemaCompleto';
const RELATORIO = process.env.RELATORIO_NOME || 'sistema-completo';

module.exports = {
  default: {
    requireModule: ['ts-node/register'],
    require: ['e2e/support/**/*.ts', 'e2e/step-definitions/**/*.ts'],
    paths: ['e2e/features/**/*.feature'],

    // Todos os cenários marcados com @sistemaCompleto — por construção,
    // "tudo que o @smoke não cobriu" (ver e2e/SMOKE.md).
    tags: TAGS,

    // ⚠️ NOVO (09/out/2026) -- mesma auditoria de confiabilidade do
    // cucumber.smoke.config.cjs (ver comentário completo lá): runs de CI
    // consecutivos (#97-#100) falharam cada um num cenário DIFERENTE,
    // sempre "function timed out... 20000 milliseconds" -- sinal de teste
    // instável (runner lento/round-trip do Supabase), não de bug real.
    // `retry: 1` evita que uma lentidão pontual vire alarme falso, sem
    // esconder instabilidade de verdade (o relatório mostra as tentativas).
    retry: 1,

    // SEM --parallel (06/set/2026, issue #75) -- ver o comentário completo
    // (e a atualização de que isso sozinho NÃO resolveu) em
    // cucumber.smoke.config.cjs.

    format: [
      'progress-bar',
      `html:e2e/reports/${RELATORIO}-report.html`,
      `json:e2e/reports/${RELATORIO}-report.json`,
      // Diagnóstico novo -- ver comentário completo em
      // cucumber.smoke.config.cjs.
      `message:e2e/reports/${RELATORIO}-messages.ndjson`,
    ],
    formatOptions: {
      snippetInterface: 'async-await',
    },
    publishQuiet: true,
  },
};
