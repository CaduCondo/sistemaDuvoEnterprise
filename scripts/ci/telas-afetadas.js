#!/usr/bin/env node
/**
 * Usado pelo .github/workflows/smoke.yml (issue #157): lê a lista de
 * arquivos alterados no pacote (um por linha, na entrada padrão) e grava em
 * $GITHUB_OUTPUT as expressões de tag do sanity e do restante da 2a rodada.
 *
 *   git diff --name-only ANTES DEPOIS | node scripts/ci/telas-afetadas.js
 */
const fs = require("fs");
const { tagsAfetadas, expressoesSanity } = require("./lib/telasAfetadas.cjs");

const entrada = fs.readFileSync(0, "utf8");
const arquivos = entrada.split("\n").filter(Boolean);
const tags = tagsAfetadas(arquivos);
const { sanity, restante } = expressoesSanity(tags);

console.log(`Arquivos alterados: ${arquivos.length}`);
console.log(`Telas afetadas: ${tags.length ? tags.join(", ") : "(nenhuma tela específica -- sem sanity)"}`);
console.log(`Sanity:   ${sanity || "(não roda)"}`);
console.log(`Restante: ${restante}`);

if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(
    process.env.GITHUB_OUTPUT,
    `telas=${tags.join(" ")}\nsanity=${sanity}\nrestante=${restante}\n`
  );
}
