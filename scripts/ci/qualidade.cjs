// Uso: node scripts/ci/qualidade.cjs <lint.txt> <tipos.txt> <codigo-lint> <codigo-tipos> <pasta-saida>
// Junta as saídas de lint/tsc e a cobertura (coverage/coverage-summary.json) em seções do relatório.
const fs = require("node:fs");
const path = require("node:path");
const { secaoDeComando, secaoDeCobertura } = require("./lib/qualidade.cjs");

const [lintTxt, tiposTxt, codLint, codTipos, saida = "relatorios/secoes"] = process.argv.slice(2);
const ler = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "");
const contar = (txt, re) => (txt.match(re) || []).length;
fs.mkdirSync(saida, { recursive: true });

const lint = secaoDeComando("qualidade-lint", "Qualidade — lint", {
  codigo: Number(codLint), avisos: contar(ler(lintTxt), /Warning:/g), erros: contar(ler(lintTxt), /Error:/g) });
const tipos = secaoDeComando("qualidade-tipos", "Qualidade — tipos (TypeScript)", {
  codigo: Number(codTipos), erros: contar(ler(tiposTxt), /error TS/g) });
let resumo = null;
try { resumo = JSON.parse(ler("coverage/coverage-summary.json")); } catch { /* vira nao-rodou */ }
const cob = secaoDeCobertura(resumo, { minimo: Number(process.env.COBERTURA_MINIMA || 0) });

for (const s of [lint, tipos, cob]) {
  fs.writeFileSync(path.join(saida, `${s.secao}.json`), JSON.stringify(s, null, 2));
  console.log(`${s.titulo}: ${s.status} — ${s.resumo}`);
}
process.exit([lint, tipos, cob].some((s) => s.status === "falhou") ? 1 : 0);
