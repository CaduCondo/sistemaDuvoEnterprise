// Uso: node scripts/ci/varrer-segredos.cjs <caminho-do-gitleaks> [saida.json]
// Roda o Gitleaks duas vezes (arquivos atuais e histórico) e grava a seção.
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { secaoDeSegredos } = require("./lib/segredos.cjs");

const gl = process.argv[2] || "./gitleaks";
const saida = process.argv[3] || "relatorios/secoes/seguranca-segredos.json";
fs.mkdirSync(path.dirname(saida), { recursive: true });

function varrer(extra, arq) {
  const r = spawnSync(gl, ["detect", "--source", ".", "--redact", "--report-format", "json", "--report-path", arq, ...extra], { encoding: "utf8" });
  if (r.status !== 0 && r.status !== 1) { console.error(r.stderr); process.exit(2); }
  // Sem leitura do relatório não dá para afirmar "sem segredos": é erro, nunca "passou".
  if (r.status === 1 && !fs.existsSync(arq)) { console.error("Gitleaks achou algo mas não gravou o relatório:", r.stderr); process.exit(2); }
  return fs.existsSync(arq) ? JSON.parse(fs.readFileSync(arq, "utf8")) : [];
}
const atuais = varrer(["--no-git"], path.join(path.dirname(saida), "gitleaks-atuais.json"));
const historico = varrer([], path.join(path.dirname(saida), "gitleaks-historico.json"));
const secao = secaoDeSegredos({ atuais, historico });
fs.writeFileSync(saida, JSON.stringify(secao, null, 2));
console.log(`${secao.titulo}: ${secao.status} — ${secao.resumo}`);
process.exit(secao.status === "falhou" ? 1 : 0);
