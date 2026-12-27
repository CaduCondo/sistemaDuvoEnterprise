/**
 * Reset de DEV -- limpa os anexos do Storage do DEV que ficaram sem dono.
 *
 * Por que: o reset (3-anonimizar.sql) esvazia as colunas de anexo no banco
 * (contratos, comprovantes, caucao) e as fotos dos imoveis passam a apontar
 * para o Storage de PRODUCAO. Os arquivos antigos que os testes subiram no
 * DEV ficam orfaos e ocupam o limite gratis de 1 GB do Supabase (dez/2026:
 * 1,3 GB usados, 1,25 GB so de contratos em PDF). Aqui apagamos essas pastas.
 *
 * NAO mexe em: ci-reports/ (tem retencao propria, scripts/enviar-relatorio-email.js)
 * nem em user-signatures/.
 *
 * Trava: so roda se a URL do Supabase for a do banco de DEV
 * (supabase-environments.json). Nunca toca em producao.
 */
const fs = require("fs");
const path = require("path");

const URL_BASE = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const CHAVE = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const BUCKET = "uploads";
const PASTAS = ["rental-attachments", "payment-attachments", "deposit-attachments", "property-images"];

const envs = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "supabase-environments.json"), "utf8"));

if (!URL_BASE || !CHAVE) {
  console.warn("[limpar-storage] sem NEXT_PUBLIC_SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY -- pulando.");
  process.exit(0);
}
if (!URL_BASE.includes(envs.development) || URL_BASE.includes(envs.production)) {
  console.error(`[limpar-storage] a URL (${URL_BASE}) nao e a do banco de DEV -- BLOQUEADO.`);
  process.exit(1);
}

const cab = { Authorization: `Bearer ${CHAVE}`, apikey: CHAVE, "Content-Type": "application/json" };

async function listar(pasta) {
  const r = await fetch(`${URL_BASE}/storage/v1/object/list/${BUCKET}`, {
    method: "POST",
    headers: cab,
    body: JSON.stringify({ prefix: pasta, limit: 1000, offset: 0 }),
  });
  if (!r.ok) throw new Error(`listar ${pasta}: ${r.status}`);
  return (await r.json()).filter((o) => o.id).map((o) => `${pasta}/${o.name}`);
}

(async () => {
  let total = 0;
  for (const pasta of PASTAS) {
    // Repete: cada listagem traz no maximo 1000 arquivos.
    for (let volta = 0; volta < 50; volta++) {
      const arquivos = await listar(pasta);
      if (!arquivos.length) break;
      const r = await fetch(`${URL_BASE}/storage/v1/object/${BUCKET}`, {
        method: "DELETE",
        headers: cab,
        body: JSON.stringify({ prefixes: arquivos }),
      });
      if (!r.ok) throw new Error(`apagar ${pasta}: ${r.status} ${await r.text()}`);
      total += arquivos.length;
    }
    console.log(`[limpar-storage] ${pasta}: limpa.`);
  }
  console.log(`[limpar-storage] ${total} arquivo(s) orfao(s) apagado(s) do Storage de DEV.`);
})().catch((e) => {
  // Limpeza e "bonus": nao derruba o reset que ja deu certo.
  console.warn(`[limpar-storage] falhou: ${e.message}`);
});
