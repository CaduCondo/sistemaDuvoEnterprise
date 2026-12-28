// Uso: node scripts/ci/auditar-dependencias.cjs [saida.json]
// Roda `npm audit` só nas dependências de produção e grava a seção do relatório.
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { secaoDeAuditoria } = require("./lib/auditoriaDependencias.cjs");

const r = spawnSync("npm", ["audit", "--omit=dev", "--json"], { encoding: "utf8", maxBuffer: 50 * 1024 * 1024 });
let auditoria = null;
try { auditoria = JSON.parse(r.stdout); } catch { /* sem JSON: vira "nao-rodou" */ }
const secao = secaoDeAuditoria(auditoria, { barrar: process.env.AUDIT_BARRAR === "sim" });
const saida = process.argv[2] || "relatorios/secoes/seguranca-dependencias.json";
fs.mkdirSync(path.dirname(saida), { recursive: true });
fs.writeFileSync(saida, JSON.stringify(secao, null, 2));
console.log(`${secao.titulo}: ${secao.status} — ${secao.resumo}`);
