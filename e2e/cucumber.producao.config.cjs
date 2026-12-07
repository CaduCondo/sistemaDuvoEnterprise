/**
 * Verificação de PRODUÇÃO pós-deploy (issue #157). Roda só no push da `main`,
 * depois que a Vercel publica, contra https://duvoenterprise.com.br.
 *
 * Carrega SÓ e2e/producao/ -- nem os passos nem os ganchos dos outros testes,
 * porque aqueles falam com o banco (ver e2e/producao/producao.feature).
 */
const path = require('path');

process.env.TS_NODE_PROJECT = path.join(__dirname, 'tsconfig.json');
process.env.TS_NODE_TRANSPILE_ONLY = 'true';

module.exports = {
  default: {
    requireModule: ['ts-node/register'],
    require: ['e2e/producao/**/*.ts'],
    paths: ['e2e/producao/**/*.feature'],
    tags: '@producao',
    retry: 1,
    format: ['progress-bar', 'html:e2e/reports/producao-report.html', 'json:e2e/reports/producao-report.json'],
    formatOptions: { snippetInterface: 'async-await' },
  },
};
