// Uso: node scripts/ci/avaliar-rls.cjs <rls.json> [saida.json]
// A lista de exceções vem da variável RLS_EXCECOES (secret privado do GitHub,
// JSON {tabela: [problemas]}). Sem ela a seção fica "nao-rodou". Nomes de
// tabela só aparecem se MOSTRAR_NOMES=sim (uso local): logs públicos não os trazem.
const fs = require("node:fs");
const path = require("node:path");
const { avaliarRls } = require("./lib/rls.cjs");
const { criarSecao } = require("./lib/secao.cjs");

const saida = process.argv[3] || "relatorios/secoes/seguranca-rls.json";
fs.mkdirSync(path.dirname(saida), { recursive: true });
let secao;
if (!process.env.RLS_EXCECOES) {
  secao = criarSecao({ secao: "seguranca-rls", titulo: "Segurança — banco (RLS)", status: "nao-rodou",
    resumo: "secret RLS_EXCECOES não configurado" });
} else {
  const tabelas = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  secao = avaliarRls(tabelas, JSON.parse(process.env.RLS_EXCECOES), { mostrarNomes: process.env.MOSTRAR_NOMES === "sim" });
}
fs.writeFileSync(saida, JSON.stringify(secao, null, 2));
console.log(`${secao.titulo}: ${secao.status} — ${secao.resumo}`);
process.exit(secao.status === "falhou" ? 1 : 0);
