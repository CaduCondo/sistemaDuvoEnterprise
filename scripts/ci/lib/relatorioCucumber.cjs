/**
 * Lê o relatório JSON do Cucumber e devolve uma lista simples de cenários,
 * no formato que o resto do CI usa (issue #157): e-mail, issue automática,
 * histórico das 5 últimas rodadas.
 *
 * Formato do Cucumber JSON: lista de features; cada uma com `elements`
 * (cenários); cada cenário com `steps`. Os ganchos (Before/After de
 * hooks.ts) aparecem como passos com `hidden: true` -- é no After que ficam
 * a foto final, o vídeo e a massa usada (anexos = `embeddings`).
 */

function decodificarTexto(embedding) {
  try {
    return Buffer.from(embedding.data, "base64").toString("utf8");
  } catch {
    return "";
  }
}

/**
 * Um cenário do relatório -> objeto simples.
 *   status: "passou" | "falhou" | "pulado"
 *   instavel: true quando passou só na 2a tentativa (retry: 1 das configs)
 */
function lerCenario(feature, el, rodada) {
  let duracaoNs = 0;
  let falhou = false;
  let pulado = false;
  const passos = [];
  let massa = null;
  let erro = null;
  // { tipo: "imagem"|"video", mime, data(base64), passo }
  // `passo` = posição (em `passos`) do passo a que a imagem pertence (issue
  // #159): a evidência é tirada num gancho AfterStep, e o Cucumber anexa o
  // que o AfterStep anexa NO PRÓPRIO passo. Imagem de gancho escondido
  // (Before/After) vai para o último passo visível que já rodou. Vídeo é do
  // cenário inteiro (passo = null). A ordem importa: o passo entra na lista
  // ANTES de ler os anexos dele (a 1a versão lia antes e jogava a evidência
  // um passo acima, visto na rodada 47904183830).
  const evidencias = [];
  let ultimoPassoQueRodou = null;

  for (const s of el.steps || []) {
    const r = s.result || {};
    if (typeof r.duration === "number") duracaoNs += r.duration;
    if (r.status === "failed") {
      falhou = true;
      if (!erro && r.error_message) erro = String(r.error_message);
    }
    if (r.status === "skipped" || r.status === "undefined" || r.status === "pending") pulado = true;

    if (!s.hidden) {
      passos.push({
        palavra: (s.keyword || "").trim(),
        texto: s.name || "",
        status: r.status || "desconhecido",
        // Tabela de dados do passo (ex.: "Dado que existe uma locação com:")
        // também é massa -- vai junto para a issue.
        tabela: (s.rows || []).map((row) => (row.cells || []).join(" | ")),
      });
      if (r.status === "passed" || r.status === "failed") ultimoPassoQueRodou = passos.length - 1;
    }
    for (const emb of s.embeddings || []) {
      const mime = emb.mime_type || "";
      if (mime.startsWith("image/")) evidencias.push({ tipo: "imagem", mime, data: emb.data, passo: ultimoPassoQueRodou });
      else if (mime.startsWith("video/")) evidencias.push({ tipo: "video", mime, data: emb.data, passo: null });
      else if (mime.startsWith("text/")) {
        const texto = decodificarTexto(emb);
        if (texto.startsWith("🧪 Massa")) massa = texto.replace(/^🧪 Massa usada no cenário:\s*/, "");
      }
    }

  }

  return {
    chave: `${feature.uri || feature.name}:${el.line}`,
    feature: feature.name,
    arquivo: feature.uri || "",
    linha: el.line,
    nome: el.name,
    tags: (el.tags || []).map((t) => t.name),
    rodada,
    status: falhou ? "falhou" : pulado ? "pulado" : "passou",
    duracaoS: duracaoNs / 1e9,
    passos,
    erro,
    massa,
    evidencias,
  };
}

/**
 * Relatório (já lido com JSON.parse) -> lista de cenários.
 * Com `retry: 1`, um cenário que falhou e foi refeito aparece DUAS vezes:
 * fica valendo a última tentativa, e se ela passou o cenário é marcado
 * `instavel` ("passou com atenção", pedido da #93).
 */
function lerRelatorio(features, rodada) {
  const porChave = new Map();
  for (const feature of features || []) {
    for (const el of feature.elements || []) {
      if (el.type && el.type !== "scenario") continue;
      const c = lerCenario(feature, el, rodada);
      const anterior = porChave.get(c.chave);
      c.tentativas = anterior ? anterior.tentativas + 1 : 1;
      c.instavel = c.tentativas > 1 && c.status === "passou";
      porChave.set(c.chave, c);
    }
  }
  return [...porChave.values()];
}

/** Totais de uma lista de cenários. */
function resumir(cenarios) {
  const total = cenarios.length;
  const falharam = cenarios.filter((c) => c.status === "falhou").length;
  const pulados = cenarios.filter((c) => c.status === "pulado").length;
  const instaveis = cenarios.filter((c) => c.instavel).length;
  const duracaoS = cenarios.reduce((s, c) => s + c.duracaoS, 0);
  return { total, passaram: total - falharam - pulados, falharam, pulados, instaveis, duracaoS };
}

module.exports = { lerRelatorio, resumir };
