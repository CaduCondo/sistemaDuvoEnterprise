#!/usr/bin/env node
/**
 * 1o passo do job "Relatório" do CI (issue #157).
 *
 * Junta os relatórios JSON do Cucumber de todas as rodadas que rodaram
 * (smoke, sanity, restante da 2a rodada, produção), sobe a EVIDÊNCIA de cada
 * cenário para o Storage (foto final de todos; vídeo dos que falharam) e
 * grava relatorios/consolidado.json -- que os passos seguintes (issues e
 * e-mail) usam.
 *
 * Por que subir a evidência: o Cadu não deve precisar baixar .zip do GitHub
 * para ver a prova de um teste (#70). Com a foto no Storage, a issue e a
 * página de resumo mostram a imagem direto.
 */
const fs = require("fs");
const path = require("path");
const { lerRelatorio, resumir } = require("./lib/relatorioCucumber.cjs");
const storage = require("./lib/storage.cjs");

const RUN_ID = process.env.GITHUB_RUN_ID || String(Date.now());

// Rodada -> onde o workflow baixou o relatório dela.
const RODADAS = [
  { id: "smoke", nome: "1ª rodada - Smoke", arquivo: "relatorios/smoke/smoke-report.json", job: process.env.RESULTADO_SMOKE },
  { id: "sanity", nome: "2ª rodada - Sanity (telas mexidas)", arquivo: "relatorios/completo/sanity-report.json", job: process.env.RESULTADO_COMPLETO },
  { id: "completo", nome: "2ª rodada - Sistema completo", arquivo: "relatorios/completo/sistema-completo-report.json", job: process.env.RESULTADO_COMPLETO },
  { id: "producao", nome: "Produção (pós-deploy)", arquivo: "relatorios/producao/producao-report.json", job: process.env.RESULTADO_PRODUCAO },
];

function extensao(mime) {
  if (mime.includes("jpeg")) return "jpg";
  if (mime.includes("png")) return "png";
  if (mime.includes("webm")) return "webm";
  return "bin";
}

async function principal() {
  const rodadas = [];
  const cenarios = [];
  for (const r of RODADAS) {
    if (!fs.existsSync(r.arquivo)) {
      rodadas.push({ ...r, rodou: false });
      continue;
    }
    let features = [];
    try {
      features = JSON.parse(fs.readFileSync(r.arquivo, "utf8"));
    } catch (e) {
      console.warn(`[relatorio] não consegui ler ${r.arquivo}: ${e.message}`);
      rodadas.push({ ...r, rodou: false, erroLeitura: true });
      continue;
    }
    const lista = lerRelatorio(features, r.id);
    cenarios.push(...lista);
    rodadas.push({ ...r, rodou: true, ...resumir(lista) });
  }

  // Sobe as evidências (8 de cada vez). O nome do arquivo usa a posição do
  // cenário -- único dentro da rodada do CI.
  let subidas = 0;
  await storage.emLotes(cenarios, 8, async (c, i) => {
    c.evidenciaUrls = [];
    for (const [j, ev] of c.evidencias.entries()) {
      // Vídeo só de quem falhou (os que passam já não guardam vídeo).
      // Prefixo "ok-" = cenário que passou: na rodada seguinte essas fotos são
      // apagadas (só a rodada mais recente guarda a prova de quem passou; as
      // evidências de FALHA ficam enquanto a rodada estiver no histórico de 5).
      // Motivo: o Storage do DEV é do plano gratuito (1 GB) e uma rodada
      // completa tem ~250 fotos.
      const prefixo = c.status === "falhou" ? "falha" : "ok";
      const caminho = `ci-reports/${RUN_ID}/evidencias/${prefixo}-${String(i).padStart(3, "0")}-${j}.${extensao(ev.mime)}`;
      const url = await storage.subir(caminho, Buffer.from(ev.data, "base64"), ev.mime);
      if (url) {
        c.evidenciaUrls.push({ tipo: ev.tipo, url, passo: ev.passo ?? null });
        subidas++;
      }
    }
    delete c.evidencias; // não carregar base64 no consolidado
  });
  console.log(`[relatorio] ${cenarios.length} cenários lidos, ${subidas} evidências publicadas.`);

  fs.mkdirSync("relatorios", { recursive: true });
  fs.writeFileSync(path.join("relatorios", "consolidado.json"), JSON.stringify({ rodadas, cenarios }, null, 1));
}

principal().catch((e) => {
  console.error(`[relatorio] erro inesperado: ${e.stack || e.message}`);
  fs.mkdirSync("relatorios", { recursive: true });
  fs.writeFileSync(path.join("relatorios", "consolidado.json"), JSON.stringify({ rodadas: [], cenarios: [] }));
});
