#!/usr/bin/env node
/**
 * Conta a "massa" do banco de DEV (linhas de cada tabela + arquivos do
 * Storage) antes e depois de uma rodada de testes, para PROVAR que a rodada
 * não deixou resíduo (pedido do Cadu, 27/dez/2026).
 *
 *   node scripts/ci/massa.js salvar  <arquivo.json>   -> tira a "foto" de agora
 *   node scripts/ci/massa.js comparar <arquivo.json>  -> compara agora x foto
 *
 * `comparar` imprime uma tabela (e a grava no resumo do GitHub Actions) e
 * sai com código 1 se QUALQUER tabela/bucket CRESCEU em relação à foto.
 * Diminuir não é problema (a limpeza pode ter apagado sobras antigas).
 *
 * Trava: só roda contra o banco de DEV (supabase-environments.json).
 * Só LÊ -- nunca altera nada.
 */
const fs = require("fs");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");

const URL_BASE = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const CHAVE = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const BUCKET = "uploads";
// Relatórios do próprio CI ficam no Storage e têm retenção própria.
const IGNORAR_NO_STORAGE = ["ci-reports"];
// Lista de reserva caso a descoberta automática das tabelas falhe.
const TABELAS_RESERVA = [
  "admin_fee_exempt_locations", "audit_logs", "configs", "contract_signatures",
  "credit_check_authorized_users", "credit_checks", "deposit_installments", "email_settings",
  "fee_history_authorized_users", "fee_payment_history", "location_expenses", "locations",
  "management_fee_exempt_locations", "payment_agreements", "payment_methods", "payments",
  "properties", "rentals", "role_menu_permissions", "signature_settings", "system_users",
  "tenants", "user_location_permissions",
];

function conferirQueEDev() {
  const envs = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "supabase-environments.json"), "utf8"));
  if (!URL_BASE || !CHAVE) {
    console.warn("[massa] sem NEXT_PUBLIC_SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY -- pulando.");
    process.exit(0);
  }
  if (!URL_BASE.includes(envs.development) || URL_BASE.includes(envs.production)) {
    console.error("[massa] RECUSADO: a URL não é a do banco de DEV.");
    process.exit(2);
  }
}

async function descobrirTabelas() {
  try {
    const r = await fetch(`${URL_BASE}/rest/v1/`, { headers: { apikey: CHAVE, Authorization: `Bearer ${CHAVE}` } });
    const j = await r.json();
    const nomes = Object.keys(j.definitions || {});
    if (nomes.length > 0) return nomes.sort();
  } catch {
    /* cai na lista de reserva */
  }
  return TABELAS_RESERVA;
}

async function contarStorage(sb) {
  let arquivos = 0;
  let bytes = 0;
  async function andar(prefixo) {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await sb.storage.from(BUCKET).list(prefixo, { limit: 1000, offset });
      if (error || !data || data.length === 0) return;
      for (const item of data) {
        const caminho = prefixo ? `${prefixo}/${item.name}` : item.name;
        if (item.id === null) {
          if (!prefixo && IGNORAR_NO_STORAGE.includes(item.name)) continue;
          await andar(caminho);
        } else {
          arquivos += 1;
          bytes += item.metadata?.size || 0;
        }
      }
      if (data.length < 1000) return;
    }
  }
  await andar("");
  return { arquivos, bytes };
}

async function tirarFoto() {
  const sb = createClient(URL_BASE, CHAVE, { auth: { persistSession: false, autoRefreshToken: false } });
  const tabelas = {};
  for (const t of await descobrirTabelas()) {
    const { count, error } = await sb.from(t).select("*", { count: "exact", head: true });
    if (!error) tabelas[t] = count ?? 0;
  }
  return { tabelas, storage: await contarStorage(sb) };
}

async function main() {
  const [, , comando, arquivo] = process.argv;
  if (!["salvar", "comparar"].includes(comando) || !arquivo) {
    console.error("uso: node scripts/ci/massa.js salvar|comparar <arquivo.json>");
    process.exit(64);
  }
  conferirQueEDev();
  const agora = await tirarFoto();

  if (comando === "salvar") {
    fs.writeFileSync(arquivo, JSON.stringify(agora, null, 2));
    console.log(`[massa] foto salva em ${arquivo}: ${Object.keys(agora.tabelas).length} tabelas, ${agora.storage.arquivos} arquivos no Storage.`);
    return;
  }

  const antes = JSON.parse(fs.readFileSync(arquivo, "utf8"));
  const linhas = [];
  let cresceu = false;
  for (const t of Object.keys(agora.tabelas)) {
    const a = antes.tabelas[t] ?? 0;
    const d = agora.tabelas[t];
    if (d > a) cresceu = true;
    if (d !== a) linhas.push({ nome: t, antes: a, depois: d });
  }
  if (agora.storage.arquivos > antes.storage.arquivos || agora.storage.bytes > antes.storage.bytes) cresceu = true;

  let texto = `### Resíduo de teste no banco de DEV: ${cresceu ? "❌ ficou sobra" : "✅ nada ficou para trás"}\n\n`;
  texto += "| Onde | Antes | Depois | Diferença |\n|---|---:|---:|---:|\n";
  for (const l of linhas) texto += `| ${l.nome} | ${l.antes} | ${l.depois} | ${l.depois - l.antes > 0 ? "+" : ""}${l.depois - l.antes} |\n`;
  texto += `| Storage (arquivos) | ${antes.storage.arquivos} | ${agora.storage.arquivos} | ${agora.storage.arquivos - antes.storage.arquivos} |\n`;
  texto += `| Storage (bytes) | ${antes.storage.bytes} | ${agora.storage.bytes} | ${agora.storage.bytes - antes.storage.bytes} |\n`;
  if (linhas.length === 0) texto += "\nTodas as tabelas ficaram com exatamente a mesma contagem.\n";

  console.log(texto);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, texto + "\n");
  process.exit(cresceu ? 1 : 0);
}

main().catch((e) => {
  console.error("[massa] erro:", e.message);
  process.exit(3);
});
