#!/usr/bin/env node
/**
 * 3o (último) passo do job "Relatório" do CI -- envia UM e-mail com o
 * resultado da rodada. Reescrito em 07/dez/2026 (issue #157); histórico:
 * #69 (primeiro e-mail), #70/#75 (página de resumo servida pelo próprio site).
 *
 * Usa o que os passos anteriores deixaram em relatorios/:
 *   consolidado.json  (scripts/ci/preparar-relatorio.js)  cenários + evidências
 *   issues.json       (scripts/ci/abrir-issues-de-falha.js) issues abertas
 *
 * E faz:
 *   1. lê o histórico das últimas 5 rodadas do ambiente (Storage) e guarda a
 *      de hoje -- a 6a apaga a mais antiga, junto com as evidências dela;
 *   2. lista os commits do pacote (desde a última rodada guardada);
 *   3. publica a página com TODOS os cenários e evidências;
 *   4. envia o e-mail (Resend). Assunto: "✅ Projeto D'Uvo Enterprise - DEV - PASSOU".
 *
 * Nada aqui derruba o CI: e-mail é aviso, não teste.
 *
 * Variáveis: RESEND_API_KEY, PARA (padrão: e-mail do Cadu), RESULTADO_SMOKE,
 * RESULTADO_COMPLETO, RESULTADO_PRODUCAO, BRANCH, RUN_URL, GITHUB_TOKEN,
 * NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ENVIAR_EMAIL (sim/nao).
 */
const fs = require("fs");
const storage = require("./ci/lib/storage.cjs");
const { adicionarRodada, rodadaParaGuardar, compararCenarios, avaliarDesempenho, resumoDesempenho } = require("./ci/lib/historico.cjs");
const { assunto, ambienteDaBranch, montarEmail, montarPagina } = require("./ci/lib/email.cjs");
const secoesLib = require("./ci/lib/secoes.cjs");

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const PARA = process.env.PARA || "stefcadu@gmail.com";
const DE = "D'Uvo Enterprise CI <noreply@duvoenterprise.com.br>";
const REPO = process.env.GITHUB_REPOSITORY || "CaduCondo/sistemaDuvoEnterprise";
const REPO_URL = `https://github.com/${REPO}`;
const TOKEN = process.env.GITHUB_TOKEN;
const RUN_ID = process.env.GITHUB_RUN_ID || String(Date.now());
const RUN_NUMBER = process.env.GITHUB_RUN_NUMBER || "?";
const RUN_URL = process.env.RUN_URL || "";
const SHA = process.env.GITHUB_SHA || "";
const BRANCH = process.env.BRANCH || "develop";
const AMBIENTE = ambienteDaBranch(BRANCH);
const SITE_URL = process.env.SITE_URL || "https://duvoenterprise.com.br";
const ENVIAR = (process.env.ENVIAR_EMAIL || "sim") === "sim";

const R = {
  smoke: process.env.RESULTADO_SMOKE || "desconhecido",
  completo: process.env.RESULTADO_COMPLETO || "desconhecido",
  producao: process.env.RESULTADO_PRODUCAO || "skipped",
};

async function gh(caminho) {
  if (!TOKEN) return null;
  try {
    const r = await fetch(`https://api.github.com${caminho}`, {
      headers: { Authorization: `Bearer ${TOKEN}`, Accept: "application/vnd.github+json" },
    });
    return r.ok ? r.json() : null;
  } catch {
    return null;
  }
}

function lerJson(caminho, padrao) {
  try {
    return JSON.parse(fs.readFileSync(caminho, "utf8"));
  } catch {
    return padrao;
  }
}

/** Tempo do CI = do início do primeiro job até agora (este é o último job). */
async function duracaoDoCi() {
  const jobs = await gh(`/repos/${REPO}/actions/runs/${RUN_ID}/jobs?per_page=50`);
  const inicios = ((jobs && jobs.jobs) || []).map((j) => Date.parse(j.started_at)).filter(Boolean);
  if (!inicios.length) return null;
  return (Date.now() - Math.min(...inicios)) / 1000;
}

/** Commits do pacote: desde o commit da última rodada guardada deste ambiente. */
async function commitsDoPacote(shaAnterior) {
  let lista = null;
  if (shaAnterior && shaAnterior !== SHA) {
    const cmp = await gh(`/repos/${REPO}/compare/${shaAnterior}...${SHA}`);
    if (cmp && cmp.commits) lista = cmp.commits;
  }
  if (!lista) {
    const ult = await gh(`/repos/${REPO}/commits?sha=${SHA || BRANCH}&per_page=10`);
    lista = ult || [];
  }
  return lista
    .map((c) => ({ sha: c.sha, mensagem: ((c.commit && c.commit.message) || "").split("\n")[0], merge: (c.parents || []).length > 1 }))
    .filter((c) => !c.merge) // "Merge branch..." não diz o que mudou
    .reverse(); // mais novo primeiro
}

async function principal() {
  const { rodadas = [], cenarios = [] } = lerJson("relatorios/consolidado.json", {});
  const issues = lerJson("relatorios/issues.json", []);

  // PASSOU só se TODAS as rodadas que deviam rodar passaram. Completa "não
  // rodou" porque o smoke falhou = FALHOU (o smoke já falhou).
  // Seções do relatório padrão (segurança, qualidade...): uma que FALHOU também barra.
  const recebidasSecoes = secoesLib.carregarSecoes("relatorios/secoes");
  const quadroSecoes = secoesLib.montarQuadro(recebidasSecoes, { ambiente: AMBIENTE });

  const passou =
    !secoesLib.temFalha(recebidasSecoes) &&
    R.smoke === "success" &&
    R.completo === "success" &&
    (R.producao === "success" || R.producao === "skipped") &&
    !cenarios.some((c) => c.status === "falhou");

  const dataHora = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
  const duracaoCiS = await duracaoDoCi();

  // 1. Histórico
  // Fonte do histórico: a branch `ci-historico` (dev.json / prod.json), como no projetoOrcamento;
  // o workflow baixa a branch em ./ci-historico e depois grava o arquivo novo nela. Na 1ª vez
  // (arquivo ainda não existe) semeia com o histórico antigo do Storage, para não perder as 5 rodadas.
  const nomeArquivo = `${AMBIENTE.toLowerCase()}.json`;
  const caminhoHistorico = `ci-reports/historico/${nomeArquivo}`;
  const doBranch = lerJson(`ci-historico/${nomeArquivo}`, null);
  const historicoAnterior = Array.isArray(doBranch) ? doBranch : (await storage.baixarJson(caminhoHistorico)) || [];
  const suites = {};
  for (const r of rodadas.filter((x) => x.rodou)) suites[r.id] = { total: r.total, passaram: r.passaram, falharam: r.falharam, duracaoS: r.duracaoS };
  const hoje = rodadaParaGuardar({
    runId: RUN_ID, runNumber: RUN_NUMBER, data: dataHora, ambiente: AMBIENTE, branch: BRANCH, sha: SHA,
    resultado: passou ? "PASSOU" : "FALHOU", duracaoCiS, suites, cenarios,
  });
  const anteriores = historicoAnterior.filter((h) => String(h.runId) !== String(RUN_ID));
  const { historico, removidas } = adicionarRodada(historicoAnterior, hoje);
  const comparacao = compararCenarios(cenarios, anteriores);
  // Teste de desempenho: tempo de hoje x média das rodadas anteriores (só avisa, nunca derruba o CI)
  const desempenho = avaliarDesempenho({ cenarios, historicoAnterior: anteriores, duracaoCiS, suites });
  console.log(`[desempenho] CI ${desempenho.total.situacao}; ${desempenho.regressoes.length} regressão(ões), ${desempenho.melhoras.length} melhora(s), ${desempenho.semBase} sem base.`);

  // 2. Commits
  const ultima = anteriores[anteriores.length - 1];
  const commits = await commitsDoPacote(ultima && ultima.sha);

  const dados = {
    ambiente: AMBIENTE, passou, branch: BRANCH, sha: SHA, runNumber: RUN_NUMBER, runUrl: RUN_URL, repoUrl: REPO_URL,
    dataHora, rodadas, cenarios, issues, secoes: quadroSecoes, commits, historico, historicoAnterior: anteriores, comparacao, desempenho, duracaoCiS,
  };

  // 3. Página com todos os cenários (servida por /api/ci-reports/{runId}, ver #75)
  const urlPagina = await storage.subir(`ci-reports/${RUN_ID}/resumo.html`, montarPagina(dados), "text/html; charset=utf-8");
  dados.linkPagina = urlPagina ? `${SITE_URL}/api/ci-reports/${RUN_ID}` : null;

  // Guarda o histórico e apaga as evidências das rodadas que saíram (mantém só 5).
  // Arquivo que o workflow commita na branch ci-historico (no máx. 5 rodadas, a 6ª tira a mais antiga).
  fs.mkdirSync("relatorios/historico", { recursive: true });
  fs.writeFileSync(`relatorios/historico/${nomeArquivo}`, JSON.stringify(historico, null, 1));
  if (storage.configurado()) {
    await storage.subir(caminhoHistorico, JSON.stringify(historico), "application/json");
    // Fotos de quem PASSOU só ficam na rodada mais recente (ver preparar-relatorio.js).
    for (const r of anteriores) {
      // "ok-..." = quem passou; ".jpg" sem prefixo = rodadas de antes do prefixo
      // (quem passou sempre foi JPEG; falha é PNG/vídeo e fica).
      const n = await storage.apagarArquivosSe(`ci-reports/${r.runId}/evidencias`, (nome) => nome.startsWith("ok-") || (!nome.startsWith("falha-") && nome.endsWith(".jpg")));
      if (n) console.log(`[email] rodada #${r.runNumber}: ${n} foto(s) de cenários que passaram apagadas (fica só a da rodada nova).`);
    }
    for (const r of removidas) {
      const ok = await storage.apagarPasta(`ci-reports/${r.runId}`);
      console.log(`[email] rodada antiga #${r.runNumber} saiu do histórico; evidências apagadas: ${ok}`);
    }
  }

  // Resumo na própria página do Actions (aba Summary)
  if (process.env.GITHUB_STEP_SUMMARY) {
    const linhas = [
      `## ${assunto(AMBIENTE, passou)}`,
      "",
      ...rodadas.map((r) => (r.rodou ? `- ${r.falharam ? "❌" : "✅"} **${r.nome}:** ${r.passaram}/${r.total} passaram (${Math.round(r.duracaoS)}s)` : `- ⏭️ **${r.nome}:** não rodou`)),
      "",
      resumoDesempenho(desempenho),
      "",
      secoesLib.resumoMd(quadroSecoes),
      "",
      ...issues.map((i) => `- 🐞 [#${i.numero}](${i.url}) ${i.cenario}`),
      "",
      dados.linkPagina ? `📊 [Relatório com todos os cenários e evidências](${dados.linkPagina})` : "",
    ];
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, linhas.join("\n") + "\n");
  }

  // 4. E-mail
  // DEV só avisa o que é novo (pedido do Cadu, 07/dez/2026 -- muitos e-mails
  // "DEV - PASSOU" na mesma noite): manda quando FALHA e quando VOLTA a passar
  // depois de uma falha. PASSOU depois de PASSOU fica só no histórico (aparece
  // no próximo e-mail). PROD manda sempre. Rodada manual (workflow_dispatch) também.
  const manual = process.env.GITHUB_EVENT_NAME === "workflow_dispatch";
  if (ENVIAR && AMBIENTE === "DEV" && passou && !manual && ultima && ultima.resultado === "PASSOU") {
    console.log("[email] DEV passou de novo (a anterior também passou) -- sem e-mail; resultado guardado no histórico.");
    return;
  }
  if (!ENVIAR) {
    console.log("[email] esta rodada não manda e-mail (não é a última da sequência).");
    return;
  }
  if (!RESEND_API_KEY) {
    console.warn("[email] RESEND_API_KEY não configurada -- e-mail não enviado.");
    return;
  }
  const resposta = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: DE, to: [PARA], subject: assunto(AMBIENTE, passou), html: montarEmail(dados) }),
  });
  if (!resposta.ok) {
    console.error(`[email] Resend recusou (${resposta.status}): ${await resposta.text().catch(() => "")}`);
    return;
  }
  console.log(`[email] enviado: ${assunto(AMBIENTE, passou)}`);
}

principal().catch((e) => console.error(`[email] erro inesperado: ${e.stack || e.message}`));
