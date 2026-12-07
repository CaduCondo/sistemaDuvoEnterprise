#!/usr/bin/env node
/**
 * 2o passo do job "Relatório" do CI (issue #157): para cada cenário que
 * FALHOU, abre uma issue no GitHub com tudo o que alguém precisa para
 * reproduzir e corrigir -- passo a passo, erro, massa usada, pré-requisitos
 * de massa (os passos "Dado" e suas tabelas), evidências (foto e vídeo) e o
 * comando para rodar só aquele cenário.
 *
 * Regras para não virar bombardeio (pedido do Cadu):
 *  - Já existe issue ABERTA do mesmo cenário? Não abre outra e NÃO comenta
 *    (comentário gera e-mail do GitHub): só atualiza, em silêncio, o trecho
 *    "Última falha" do corpo da issue que já existe.
 *  - No máximo MAX_NOVAS issues novas por rodada. Se falhar mais que isso,
 *    o resto vai junto numa issue só ("N cenários falharam na rodada X") --
 *    quase sempre é uma causa única (ex.: login quebrado derruba tudo).
 *
 *  - Nunca atribui a issue a ninguém nem menciona pessoa ou outra issue
 *    (@alguém / #número): cada uma dessas coisas faz o GitHub mandar e-mail.
 *    O Cadu já recebe o link de cada issue no e-mail do relatório (pedido
 *    dele, 07/dez/2026).
 *
 * Grava relatorios/issues.json com a lista (o e-mail usa para os links).
 * Não derruba o CI se a API do GitHub falhar.
 */
const fs = require("fs");

const TOKEN = process.env.GITHUB_TOKEN;
const REPO = process.env.GITHUB_REPOSITORY || "CaduCondo/sistemaDuvoEnterprise";
const RUN_URL = process.env.RUN_URL || "";
const RUN_NUMBER = process.env.GITHUB_RUN_NUMBER || "?";
const SHA = process.env.GITHUB_SHA || "";
const BRANCH = process.env.BRANCH || "";
const AMBIENTE = process.env.AMBIENTE || "DEV";
const PROJECT_TOKEN = process.env.PROJECT_TOKEN; // opcional: para pôr a issue no kanban
const MAX_NOVAS = Number(process.env.MAX_ISSUES_NOVAS || 5);
const ROTULO = "ci-falha";
const MARCA_INICIO = "<!-- ultima-falha-inicio -->";
const MARCA_FIM = "<!-- ultima-falha-fim -->";

async function gh(caminho, opcoes = {}) {
  const r = await fetch(`https://api.github.com${caminho}`, {
    ...opcoes,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      ...(opcoes.headers || {}),
    },
  });
  if (!r.ok) throw new Error(`GitHub ${opcoes.method || "GET"} ${caminho} -> ${r.status}: ${await r.text()}`);
  return r.status === 204 ? null : r.json();
}

function tituloDe(c) {
  return `[CI] Teste falhou: ${c.nome}`.slice(0, 250);
}

const ICONE = { passed: "✅", failed: "❌", skipped: "⏭️", undefined: "❔", pending: "⏸️" };

function trechoUltimaFalha(c) {
  return [
    MARCA_INICIO,
    `**Última falha:** [rodada ${RUN_NUMBER}](${RUN_URL}) · ${AMBIENTE} · branch \`${BRANCH}\` · commit \`${SHA.slice(0, 7)}\` · ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`,
    MARCA_FIM,
  ].join("\n");
}

function corpoDaIssue(c) {
  const passos = c.passos
    .map((p, i) => {
      const linha = `${i + 1}. ${ICONE[p.status] || "•"} **${p.palavra}** ${p.texto}`;
      const tabela = p.tabela && p.tabela.length ? "\n" + p.tabela.map((l) => `   - \`${l}\``).join("\n") : "";
      return linha + tabela;
    })
    .join("\n");
  // Pré-requisitos de massa = os passos "Dado"/"E" do começo, antes do 1o "Quando".
  const requisitos = [];
  for (const p of c.passos) {
    if (/^quando/i.test(p.palavra)) break;
    requisitos.push(`- ${p.palavra} ${p.texto}${p.tabela && p.tabela.length ? ` (${p.tabela.join(" ; ")})` : ""}`);
  }
  const imagens = (c.evidenciaUrls || []).filter((e) => e.tipo === "imagem").map((e) => `![Tela no momento da falha](${e.url})`);
  const videos = (c.evidenciaUrls || []).filter((e) => e.tipo === "video").map((e) => `- 🎥 [Vídeo do passo a passo até a falha](${e.url})`);
  return [
    `> Issue aberta automaticamente pelo CI. Um teste automático falhou — pode ser **bug do sistema** ou **bug do teste**: a primeira tarefa é descobrir qual.`,
    "",
    trechoUltimaFalha(c),
    "",
    "## Cenário",
    `- **Nome:** ${c.nome}`,
    `- **Funcionalidade:** ${c.feature}`,
    `- **Arquivo:** \`${c.arquivo}:${c.linha}\``,
    `- **Rodada:** ${c.rodada}`,
    `- **Tags:** ${c.tags.map((t) => `\`${t}\``).join(" ")}`,
    "",
    "## Passo a passo (o que o teste fez)",
    passos || "_(sem passos no relatório)_",
    "",
    "## Resultado esperado",
    "Todos os passos acima passando (✅).",
    "",
    "## Resultado obtido",
    "```",
    (c.erro || "(sem mensagem de erro no relatório)").slice(0, 2500),
    "```",
    "",
    "## Massa usada",
    "**Pré-requisitos de massa** (o que o cenário prepara antes de agir):",
    requisitos.length ? requisitos.join("\n") : "- _(nenhum passo de preparo)_",
    "",
    "**Dados que o cenário criou/usou** (anexados pelo `e2e/step-definitions/hooks.ts`; campos sensíveis mascarados):",
    "```json",
    (c.massa || "(não anexada)").slice(0, 4000),
    "```",
    "",
    "## Evidências",
    ...(imagens.length ? imagens : ["_(sem foto publicada)_"]),
    ...videos,
    `- Relatório completo e demais anexos: [rodada ${RUN_NUMBER} no GitHub Actions](${RUN_URL}) → Artifacts`,
    "",
    "## Tarefas",
    "- [ ] Rodar só este cenário e ver o vídeo: descobrir se é bug do sistema ou do teste",
    "- [ ] Bug do sistema: escrever causa raiz (arquivo/linha), corrigir, atualizar docs",
    "- [ ] Bug do teste: corrigir o teste (e explicar por que ele quebrou)",
    "- [ ] Rodar de novo e ver verde",
    "",
    "## Como rodar só este cenário",
    "```",
    `npx cucumber-js --config e2e/cucumber.config.cjs --name "${c.nome.replace(/"/g, '\\"')}"`,
    "```",
    "",
    "## Critério de aceitação (BDD)",
    "```gherkin",
    `Cenário: ${c.nome} volta a passar`,
    `  Dado a correção aplicada`,
    `  Quando o CI roda o cenário "${c.nome}"`,
    `  Então todos os passos devem passar`,
    "```",
  ].join("\n");
}

async function garantirRotulo() {
  try {
    await gh(`/repos/${REPO}/labels/${ROTULO}`);
  } catch {
    try {
      await gh(`/repos/${REPO}/labels`, {
        method: "POST",
        body: JSON.stringify({ name: ROTULO, color: "d73a4a", description: "Aberta automaticamente pelo CI quando um teste falha" }),
      });
    } catch (e) {
      console.warn(`[issues] não consegui criar o rótulo ${ROTULO}: ${e.message}`);
    }
  }
}

async function issuesAbertasDoCi() {
  const todas = [];
  for (let pagina = 1; pagina <= 5; pagina++) {
    const lote = await gh(`/repos/${REPO}/issues?state=open&labels=${ROTULO}&per_page=100&page=${pagina}`);
    todas.push(...lote);
    if (lote.length < 100) break;
  }
  return todas;
}

/** Põe a issue no Project (kanban) -- só se existir o secret PROJECT_TOKEN. */
async function adicionarAoKanban(nodeId) {
  if (!PROJECT_TOKEN || !nodeId) return;
  const [dono] = REPO.split("/");
  const gql = async (query, variables) => {
    const r = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${PROJECT_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    return r.json();
  };
  try {
    const p = await gql(`query($l:String!){user(login:$l){projectV2(number:4){id}}}`, { l: dono });
    const projeto = p && p.data && p.data.user && p.data.user.projectV2 && p.data.user.projectV2.id;
    if (!projeto) return;
    await gql(`mutation($p:ID!,$c:ID!){addProjectV2ItemById(input:{projectId:$p,contentId:$c}){item{id}}}`, { p: projeto, c: nodeId });
  } catch (e) {
    console.warn(`[issues] não consegui pôr a issue no kanban: ${e.message}`);
  }
}

async function principal() {
  const saida = [];
  const gravar = () => fs.writeFileSync("relatorios/issues.json", JSON.stringify(saida, null, 1));
  fs.mkdirSync("relatorios", { recursive: true });

  const { cenarios } = JSON.parse(fs.readFileSync("relatorios/consolidado.json", "utf8"));
  const falhos = cenarios.filter((c) => c.status === "falhou");
  if (!falhos.length) {
    console.log("[issues] nenhum cenário falhou -- nada a abrir.");
    return gravar();
  }
  if (!TOKEN) {
    console.warn("[issues] sem GITHUB_TOKEN -- não dá para abrir issue.");
    return gravar();
  }

  await garantirRotulo();
  const abertas = await issuesAbertasDoCi();
  const porTitulo = new Map(abertas.map((i) => [i.title, i]));

  const novas = [];
  for (const c of falhos) {
    const titulo = tituloDe(c);
    const existente = porTitulo.get(titulo);
    if (existente) {
      // Atualiza só o trecho "Última falha", sem comentar (não gera e-mail).
      let corpo = existente.body || "";
      const re = new RegExp(`${MARCA_INICIO}[\\s\\S]*?${MARCA_FIM}`);
      corpo = re.test(corpo) ? corpo.replace(re, trechoUltimaFalha(c)) : `${trechoUltimaFalha(c)}\n\n${corpo}`;
      try {
        await gh(`/repos/${REPO}/issues/${existente.number}`, { method: "PATCH", body: JSON.stringify({ body: corpo }) });
      } catch (e) {
        console.warn(`[issues] não consegui atualizar #${existente.number}: ${e.message}`);
      }
      saida.push({ numero: existente.number, url: existente.html_url, titulo, cenario: c.nome, chave: c.chave, nova: false });
    } else {
      novas.push(c);
    }
  }

  const individuais = novas.slice(0, MAX_NOVAS);
  const agrupadas = novas.slice(MAX_NOVAS);

  for (const c of individuais) {
    try {
      const issue = await gh(`/repos/${REPO}/issues`, {
        method: "POST",
        body: JSON.stringify({ title: tituloDe(c), body: corpoDaIssue(c), labels: ["bug", "Testes-CI", ROTULO] }),
      });
      await adicionarAoKanban(issue.node_id);
      saida.push({ numero: issue.number, url: issue.html_url, titulo: issue.title, cenario: c.nome, chave: c.chave, nova: true });
      console.log(`[issues] aberta #${issue.number}: ${issue.title}`);
    } catch (e) {
      console.warn(`[issues] não consegui abrir issue para "${c.nome}": ${e.message}`);
    }
  }

  if (agrupadas.length) {
    const titulo = `[CI] ${agrupadas.length} outros cenários falharam na rodada ${RUN_NUMBER} (${AMBIENTE})`;
    const corpo = [
      `> Aberta automaticamente pelo CI. Passou do limite de ${MAX_NOVAS} issues por rodada: quando muitos cenários quebram juntos, quase sempre é UMA causa (login, banco fora do ar, tela que não abre). Investigue por aqui primeiro.`,
      "",
      `Rodada: [${RUN_NUMBER}](${RUN_URL}) · branch \`${BRANCH}\` · commit \`${SHA.slice(0, 7)}\``,
      "",
      "| # | Cenário | Arquivo | Erro (início) | Evidência |",
      "|---|---|---|---|---|",
      ...agrupadas.map((c, i) => {
        const foto = (c.evidenciaUrls || []).find((e) => e.tipo === "imagem");
        const erro = (c.erro || "").split("\n")[0].replace(/\|/g, "/").slice(0, 120);
        return `| ${i + 1} | ${c.nome.replace(/\|/g, "/")} | \`${c.arquivo}:${c.linha}\` | ${erro} | ${foto ? `[foto](${foto.url})` : "-"} |`;
      }),
    ].join("\n");
    try {
      const issue = await gh(`/repos/${REPO}/issues`, {
        method: "POST",
        body: JSON.stringify({ title: titulo, body: corpo, labels: ["bug", "Testes-CI", ROTULO] }),
      });
      await adicionarAoKanban(issue.node_id);
      for (const c of agrupadas) saida.push({ numero: issue.number, url: issue.html_url, titulo, cenario: c.nome, chave: c.chave, nova: true });
    } catch (e) {
      console.warn(`[issues] não consegui abrir a issue agrupada: ${e.message}`);
    }
  }
  gravar();
}

principal().catch((e) => {
  console.error(`[issues] erro inesperado: ${e.stack || e.message}`);
  try {
    if (!fs.existsSync("relatorios/issues.json")) fs.writeFileSync("relatorios/issues.json", "[]");
  } catch {}
});
