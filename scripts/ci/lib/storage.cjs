/**
 * Acesso mínimo ao Supabase Storage (bucket `uploads`) pela API REST, sem
 * instalar nada no job de relatório (issue #157). Tudo aqui é "bônus" do
 * relatório: se faltar configuração ou a chamada falhar, avisa no log e
 * devolve null/false -- nunca derruba o CI.
 *
 * O projeto é o do banco de DEV (os secrets do GitHub apontam para ele) --
 * a pasta usada é sempre `ci-reports/`, que não tem nada do sistema.
 */
// .trim(): o secret do GitHub foi salvo com uma quebra de linha no fim, e isso
// partia todo link de evidência em dois ("...supabase.co" + "/storage/v1/...",
// issue #194) -- o clique abria só o endereço raiz do Supabase. Também tiramos
// a barra final, para nunca sair "//storage".
const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const CHAVE = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const BUCKET = "uploads";

function configurado() {
  return Boolean(SUPABASE_URL && CHAVE);
}

function cabecalhos(extra = {}) {
  return { Authorization: `Bearer ${CHAVE}`, apikey: CHAVE, ...extra };
}

function urlPublica(caminho) {
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${caminho}`;
}

async function subir(caminho, conteudo, contentType) {
  if (!configurado()) return null;
  try {
    const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${caminho}`, {
      method: "POST",
      headers: cabecalhos({ "Content-Type": contentType, "x-upsert": "true" }),
      body: conteudo,
    });
    if (!r.ok) {
      console.warn(`[storage] upload de ${caminho} falhou (${r.status}): ${await r.text().catch(() => "")}`);
      return null;
    }
    return urlPublica(caminho);
  } catch (e) {
    console.warn(`[storage] erro no upload de ${caminho}: ${e.message}`);
    return null;
  }
}

async function baixarJson(caminho) {
  if (!configurado()) return null;
  try {
    const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${caminho}`, { headers: cabecalhos() });
    if (!r.ok) return null;
    return JSON.parse(await r.text());
  } catch {
    return null;
  }
}

/** Lista os nomes (um nível) dentro de uma pasta. */
async function listar(prefixo) {
  if (!configurado()) return [];
  try {
    const r = await fetch(`${SUPABASE_URL}/storage/v1/object/list/${BUCKET}`, {
      method: "POST",
      headers: cabecalhos({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prefix: prefixo, limit: 1000, offset: 0 }),
    });
    if (!r.ok) return [];
    return (await r.json()).map((o) => o.name);
  } catch {
    return [];
  }
}

/** Apaga uma pasta inteira (todos os arquivos dentro, até 2 níveis). */
async function apagarPasta(prefixo) {
  if (!configurado()) return false;
  const arquivos = [];
  for (const nome of await listar(prefixo)) {
    const sub = await listar(`${prefixo}/${nome}`);
    if (sub.length) sub.forEach((s) => arquivos.push(`${prefixo}/${nome}/${s}`));
    else arquivos.push(`${prefixo}/${nome}`);
  }
  if (!arquivos.length) return true;
  try {
    const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers: cabecalhos({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prefixes: arquivos }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

/** Apaga, dentro de uma pasta, só os arquivos cujo nome passa no `filtro`. */
async function apagarArquivosSe(pasta, filtro) {
  if (!configurado()) return 0;
  const alvos = (await listar(pasta)).filter(filtro).map((n) => `${pasta}/${n}`);
  if (!alvos.length) return 0;
  try {
    const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers: cabecalhos({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prefixes: alvos }),
    });
    return r.ok ? alvos.length : 0;
  } catch {
    return 0;
  }
}

/** Roda `tarefa` em cada item, `paralelo` de cada vez. */
async function emLotes(itens, paralelo, tarefa) {
  const saida = new Array(itens.length);
  let i = 0;
  async function trabalhador() {
    while (i < itens.length) {
      const atual = i++;
      saida[atual] = await tarefa(itens[atual], atual);
    }
  }
  await Promise.all(Array.from({ length: Math.min(paralelo, itens.length) }, trabalhador));
  return saida;
}

module.exports = { configurado, subir, baixarJson, listar, apagarPasta, apagarArquivosSe, emLotes, urlPublica };
