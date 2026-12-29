/**
 * Monta o assunto e o corpo do e-mail do CI (issue #157), e a página de
 * resumo publicada (mesmo conteúdo + a lista de TODOS os cenários com a
 * evidência de cada um).
 *
 * Tudo com estilo inline e "gráficos" feitos de tabelas coloridas: Gmail e
 * Outlook cortam <style>, <svg> e JavaScript, e tabela colorida aparece
 * igual em qualquer cliente de e-mail.
 */

const PROJETO = "Projeto D'Uvo Enterprise";
const KANBAN_URL = "https://github.com/users/CaduCondo/projects/4";
const VERDE = "#16a34a";
const VERMELHO = "#dc2626";
const AMARELO = "#d97706";
const CINZA = "#64748b";

/** "✅ Projeto D'Uvo Enterprise - DEV - PASSOU" (formato pedido pelo Cadu). */
const { blocoHtml: blocoSecoes } = require("./secoes.cjs");

function assunto(ambiente, passou) {
  return `${passou ? "✅" : "❌"} ${PROJETO} - ${ambiente} - ${passou ? "PASSOU" : "FALHOU"}`;
}

/** Branch -> ambiente do título: main é produção, o resto é DEV. */
function ambienteDaBranch(branch) {
  return branch === "main" ? "PROD" : "DEV";
}

function esc(t) {
  return String(t ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function tempo(seg) {
  if (seg === null || seg === undefined || Number.isNaN(seg)) return "-";
  if (seg < 60) return `${seg.toFixed(seg < 10 ? 1 : 0)}s`;
  const m = Math.floor(seg / 60);
  const s = Math.round(seg % 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}min` : `${m}min ${String(s).padStart(2, "0")}s`;
}

function delta(diferenca, referencia) {
  if (diferenca === null || diferenca === undefined) return `<span style="color:${CINZA}">novo</span>`;
  const pct = referencia ? (diferenca / referencia) * 100 : 0;
  if (Math.abs(diferenca) < 0.5 || Math.abs(pct) < 5) return `<span style="color:${CINZA}">= igual</span>`;
  const pior = diferenca > 0;
  return `<span style="color:${pior ? VERMELHO : VERDE};font-weight:600">${pior ? "▲ +" : "▼ "}${tempo(Math.abs(diferenca)).replace(/^/, pior ? "" : "-")} (${pct > 0 ? "+" : ""}${pct.toFixed(0)}%)</span>`;
}

function caixa(titulo, conteudo) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;margin:0 0 14px 0;">
<tr><td style="padding:14px 16px;"><p style="margin:0 0 10px 0;font-size:15px;font-weight:700;color:#0f172a;">${titulo}</p>${conteudo}</td></tr></table>`;
}

/** Barra horizontal proporcional (tabela) -- um "gráfico" que sobrevive ao Gmail. */
function barra(partes, altura = 14) {
  const total = partes.reduce((s, p) => s + p.valor, 0) || 1;
  const celulas = partes
    .filter((p) => p.valor > 0)
    .map((p) => `<td width="${Math.max(1, Math.round((p.valor / total) * 100))}%" bgcolor="${p.cor}" style="height:${altura}px;line-height:${altura}px;font-size:1px;">&nbsp;</td>`)
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${celulas || `<td bgcolor="#e2e8f0" style="height:${altura}px;font-size:1px;">&nbsp;</td>`}</tr></table>`;
}

/** Linha de gráfico de barras horizontal: rótulo | barra | valor. */
function linhaGrafico(rotulo, valor, maximo, cor, textoValor, destaque) {
  const pct = maximo ? Math.max(2, Math.round((valor / maximo) * 100)) : 0;
  return `<tr>
<td style="padding:3px 8px 3px 0;font-size:12px;color:#334155;white-space:nowrap;${destaque ? "font-weight:700;" : ""}">${rotulo}</td>
<td width="60%" style="padding:3px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="${pct}%" bgcolor="${cor}" style="height:12px;font-size:1px;border-radius:3px;">&nbsp;</td><td style="font-size:1px;">&nbsp;</td></tr></table></td>
<td style="padding:3px 0 3px 8px;font-size:12px;color:#0f172a;white-space:nowrap;${destaque ? "font-weight:700;" : ""}">${textoValor}</td></tr>`;
}

function kpi(numero, rotulo, cor) {
  return `<td align="center" style="padding:8px 4px;"><div style="font-size:22px;font-weight:800;color:${cor || "#0f172a"};">${numero}</div><div style="font-size:11px;color:${CINZA};">${rotulo}</div></td>`;
}

const ROTULO_JOB = { success: "passou", failure: "falhou", cancelled: "cancelada", skipped: "não rodou" };

function blocoRodadas(rodadas) {
  const linhas = rodadas
    .map((r) => {
      if (!r.rodou) {
        const motivo = r.id === "producao" ? "só roda no push da main (produção)" : r.id === "sanity" ? "nenhuma tela específica mexida, ou o smoke falhou" : r.job === "skipped" ? "não rodou (a rodada anterior falhou: pacote barrado)" : `sem relatório (${ROTULO_JOB[r.job] || r.job || "?"})`;
        return `<tr><td style="padding:6px 0;font-size:13px;color:${CINZA};">⏭️ ${esc(r.nome)}</td><td colspan="2" style="padding:6px 0;font-size:12px;color:${CINZA};">${esc(motivo)}</td></tr>`;
      }
      const ok = r.falharam === 0;
      return `<tr><td style="padding:6px 0;font-size:13px;font-weight:600;">${ok ? "✅" : "❌"} ${esc(r.nome)}</td>
<td style="padding:6px 8px;font-size:12px;white-space:nowrap;">${r.passaram}/${r.total} passaram${r.falharam ? ` · <b style="color:${VERMELHO}">${r.falharam} falharam</b>` : ""}${r.instaveis ? ` · <span style="color:${AMARELO}">${r.instaveis} instável(is)</span>` : ""}</td>
<td style="padding:6px 0;font-size:12px;white-space:nowrap;">⏱ ${tempo(r.duracaoS)}</td></tr>
<tr><td colspan="3" style="padding:0 0 6px 0;">${barra([{ valor: r.passaram - (r.instaveis || 0), cor: VERDE }, { valor: r.instaveis || 0, cor: AMARELO }, { valor: r.falharam, cor: VERMELHO }, { valor: r.pulados || 0, cor: "#cbd5e1" }], 10)}</td></tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${linhas}</table>`;
}

function blocoHistorico(historico) {
  if (!historico.length) return "";
  const maxTempo = Math.max(...historico.map((h) => h.duracaoCiS || 0), 1);
  const ultima = historico.length - 1;
  const linhasTempo = historico
    .map((h, i) => linhaGrafico(`#${h.runNumber} · ${esc(h.data)} ${h.resultado === "PASSOU" ? "✅" : "❌"}`, h.duracaoCiS || 0, maxTempo, i === ultima ? "#2563eb" : "#93c5fd", tempo(h.duracaoCiS), i === ultima))
    .join("");
  const linhasTaxa = historico
    .map((h, i) => {
      const tot = Object.values(h.suites || {}).reduce((s, x) => s + (x.total || 0), 0);
      const pas = Object.values(h.suites || {}).reduce((s, x) => s + (x.passaram || 0), 0);
      const taxa = tot ? (pas / tot) * 100 : 0;
      return linhaGrafico(`#${h.runNumber} · ${esc(h.data)}`, taxa, 100, taxa === 100 ? VERDE : taxa >= 95 ? AMARELO : VERMELHO, `${taxa.toFixed(1)}% (${pas}/${tot})`, i === ultima);
    })
    .join("");
  return caixa(
    `📈 Últimas ${historico.length} rodadas (${esc(historico[ultima].ambiente)})`,
    `<p style="margin:0 0 4px 0;font-size:12px;color:${CINZA};">Tempo total do CI (do início ao relatório) — a barra azul forte é a de hoje</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${linhasTempo}</table>
<p style="margin:12px 0 4px 0;font-size:12px;color:${CINZA};">Taxa de sucesso (cenários que passaram)</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${linhasTaxa}</table>`
  );
}

function tabelaComparacao(lista, titulo, explicacao) {
  if (!lista.length) return "";
  const max = Math.max(...lista.map((c) => c.hoje), 1);
  const linhas = lista
    .map(
      (c) => `<tr>
<td style="padding:4px 6px 4px 0;font-size:12px;color:#0f172a;">${c.status === "falhou" ? "❌ " : ""}${esc(c.nome)}</td>
<td width="25%" style="padding:4px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="${Math.max(2, Math.round((c.hoje / max) * 100))}%" bgcolor="#60a5fa" style="height:10px;font-size:1px;">&nbsp;</td><td style="font-size:1px;">&nbsp;</td></tr></table></td>
<td style="padding:4px 6px;font-size:12px;white-space:nowrap;font-weight:600;">${tempo(c.hoje)}</td>
<td style="padding:4px 0;font-size:11px;white-space:nowrap;">${delta(c.diferenca, c.anterior)}</td></tr>`
    )
    .join("");
  return caixa(
    titulo,
    `<p style="margin:0 0 6px 0;font-size:12px;color:${CINZA};">${explicacao}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td style="font-size:11px;color:${CINZA};">Cenário</td><td></td><td style="font-size:11px;color:${CINZA};padding:0 6px;">Hoje</td><td style="font-size:11px;color:${CINZA};">vs. rodada anterior</td></tr>${linhas}</table>`
  );
}

function blocoIssues(issues, falhos) {
  if (!falhos.length) return "";
  const porChave = new Map(issues.map((i) => [i.chave, i]));
  const linhas = falhos
    .map((c) => {
      const i = porChave.get(c.chave);
      const link = i ? `<a href="${esc(i.url)}" style="color:#2563eb;font-weight:600;">#${i.numero}</a>${i.nova ? "" : ` <span style="color:${CINZA};font-size:11px;">(já existia)</span>` }` : `<span style="color:${CINZA}">não aberta</span>`;
      return `<tr><td style="padding:4px 8px 4px 0;font-size:12px;">❌ ${esc(c.nome)}<br><span style="color:${CINZA};font-size:11px;">${esc(c.rodada)} · ${esc(c.arquivo)}:${c.linha}</span></td><td style="padding:4px 0;font-size:12px;white-space:nowrap;">${link}</td></tr>`;
    })
    .join("");
  return caixa(
    `🐞 Falhas e issues abertas (${falhos.length})`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${linhas}</table>
<p style="margin:10px 0 0 0;font-size:12px;"><a href="${KANBAN_URL}" style="color:#2563eb;font-weight:600;">🗂 Abrir o kanban (GitHub Project)</a></p>`
  );
}

function blocoCommits(commits, repoUrl) {
  if (!commits.length) return caixa("📦 O que está neste pacote", `<p style="margin:0;font-size:12px;color:${CINZA};">Não consegui listar os commits desta vez.</p>`);
  const visiveis = commits.slice(0, 30);
  const linhas = visiveis
    .map((c) => `<tr><td style="padding:3px 8px 3px 0;font-size:12px;white-space:nowrap;vertical-align:top;"><a href="${esc(repoUrl)}/commit/${esc(c.sha)}" style="color:#2563eb;font-family:monospace;">${esc(c.sha.slice(0, 7))}</a></td><td style="padding:3px 0;font-size:12px;color:#0f172a;">${esc(c.mensagem)}</td></tr>`)
    .join("");
  const mais = commits.length > visiveis.length ? `<p style="margin:6px 0 0 0;font-size:11px;color:${CINZA};">+ ${commits.length - visiveis.length} commit(s)</p>` : "";
  return caixa(`📦 O que está neste pacote (${commits.length} commit${commits.length === 1 ? "" : "s"})`, `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${linhas}</table>${mais}`);
}

/** Teste de desempenho: tempo de hoje x média das rodadas anteriores (ver historico.cjs). */
function blocoDesempenho(av) {
  if (!av) return "";
  const { textoDiferenca } = require("./historico.cjs");
  const ic = { "mais lento": "🐢", "mais rápido": "⚡", normal: "✅", "sem base": "➖" };
  const linha = (nome, c) => `<tr><td style="padding:3px 8px 3px 0;font-size:12px;">${ic[c.situacao]} ${esc(nome)}</td><td style="padding:3px 0;font-size:12px;text-align:right;white-space:nowrap;">${c.hoje == null ? "?" : tempo(c.hoje)}${c.media == null ? "" : ` <span style="color:${CINZA};">(média ${tempo(c.media)}, ${esc(textoDiferenca(c))})</span>`}</td></tr>`;
  const linhas = [linha("Tempo do CI", av.total), ...av.suites.map((s) => linha(s.id, s))].join("");
  const reg = av.regressoes.length
    ? `<p style="margin:10px 0 4px 0;font-size:12px;font-weight:700;color:${VERMELHO};">🐢 Regressão de desempenho (${av.regressoes.length})</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${av.regressoes.slice(0, 10).map((c) => `<tr><td style="padding:3px 8px 3px 0;font-size:12px;">${esc(c.nome)}</td><td style="padding:3px 0;font-size:12px;text-align:right;white-space:nowrap;color:${VERMELHO};">${tempo(c.hoje)} <span style="color:${CINZA};">(média ${tempo(c.media)}, ${esc(textoDiferenca(c))})</span></td></tr>`).join("")}</table>`
    : `<p style="margin:10px 0 0 0;font-size:12px;color:${CINZA};">${av.avaliados ? `✅ Nenhum dos ${av.avaliados} cenários comparados ficou mais lento que a tolerância.` : "Ainda sem rodadas suficientes para comparar."}</p>`;
  const rod = av.melhoras.length ? `<p style="margin:6px 0 0 0;font-size:12px;color:${VERDE};">⚡ ${av.melhoras.length} cenário(s) ficaram mais rápidos que a média.</p>` : "";
  return caixa("⏱️ Desempenho (hoje × média das rodadas anteriores)", `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${linhas}</table>${reg}${rod}<p style="margin:8px 0 0 0;font-size:11px;color:${CINZA};">Conta como mais lento/rápido só se passar de ${av.tolerancia.cenario.percentual}% e de ${av.tolerancia.cenario.segundos} s (cenário). É aviso, não reprova o CI.</p>`);
}

/** Corpo do e-mail. */
function montarEmail(d) {
  const todos = d.cenarios;
  const falhos = todos.filter((c) => c.status === "falhou");
  const instaveis = todos.filter((c) => c.instavel);
  const passaram = todos.filter((c) => c.status === "passou").length;
  const taxa = todos.length ? (passaram / todos.length) * 100 : 0;
  const anterior = d.historicoAnterior[d.historicoAnterior.length - 1];
  const deltaCi = anterior && anterior.duracaoCiS ? delta(d.duracaoCiS - anterior.duracaoCiS, anterior.duracaoCiS) : "";

  const kpis = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;margin:0 0 14px 0;"><tr>
${kpi(todos.length, "cenários")}${kpi(passaram, "passaram", VERDE)}${kpi(falhos.length, "falharam", falhos.length ? VERMELHO : "#0f172a")}${kpi(instaveis.length, "instáveis", instaveis.length ? AMARELO : "#0f172a")}${kpi(`${taxa.toFixed(0)}%`, "sucesso")}${kpi(tempo(d.duracaoCiS), "tempo do CI")}
</tr>${deltaCi ? `<tr><td colspan="6" align="center" style="padding:0 0 8px 0;font-size:12px;">Tempo do CI vs. rodada anterior: ${deltaCi}</td></tr>` : ""}</table>`;

  const comparados = d.comparacao;
  const maisLentos = comparados.slice(0, 10);
  const comAnterior = comparados.filter((c) => c.anterior !== null && Math.abs(c.diferenca) >= 1);
  const piorou = [...comAnterior].sort((a, b) => b.diferenca - a.diferenca).filter((c) => c.diferenca > 0).slice(0, 5);
  const melhorou = [...comAnterior].sort((a, b) => a.diferenca - b.diferenca).filter((c) => c.diferenca < 0).slice(0, 5);

  const instaveisHtml = instaveis.length
    ? caixa(`⚠️ Passaram com atenção (${instaveis.length})`, `<p style="margin:0 0 6px 0;font-size:12px;color:${CINZA};">Falharam na 1ª tentativa e passaram na 2ª — instabilidade, não bug confirmado.</p><ul style="margin:0;padding-left:18px;font-size:12px;">${instaveis.map((c) => `<li>${esc(c.nome)}</li>`).join("")}</ul>`)
    : "";

  return `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:680px;margin:0 auto;color:#0f172a;background:#f8fafc;padding:16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${d.passou ? "#dcfce7" : "#fee2e2"};border-radius:10px;margin:0 0 14px 0;"><tr><td style="padding:16px 18px;">
<p style="margin:0;font-size:20px;font-weight:800;color:${d.passou ? "#166534" : "#991b1b"};">${esc(assunto(d.ambiente, d.passou))}</p>
<p style="margin:6px 0 0 0;font-size:13px;color:#334155;">${d.passou ? "Pacote aprovado: o caminho principal e as regras de negócio continuam funcionando." : "Pacote BARRADO: não deve evoluir nem subir até a falha ser corrigida."}</p>
<p style="margin:6px 0 0 0;font-size:12px;color:${CINZA};">Rodada #${esc(d.runNumber)} · branch <b>${esc(d.branch)}</b> · commit <a href="${esc(d.repoUrl)}/commit/${esc(d.sha)}" style="color:#2563eb;">${esc(String(d.sha).slice(0, 7))}</a> · ${esc(d.dataHora)}</p>
</td></tr></table>
${kpis}
${caixa("🧪 Rodadas de teste", blocoRodadas(d.rodadas))}
${blocoIssues(d.issues, falhos)}
${instaveisHtml}
${blocoHistorico(d.historico)}
${blocoDesempenho(d.desempenho)}
${d.secoes ? blocoSecoes(d.secoes) : ""}
${tabelaComparacao(maisLentos, "🐢 Os 10 cenários mais lentos", "Tempo de hoje e a diferença para a rodada anterior (▲ vermelho = ficou mais lento).")}
${tabelaComparacao(piorou, "⏫ Os que mais ficaram lentos", "Maior aumento de tempo em relação à rodada anterior.")}
${tabelaComparacao(melhorou, "⏬ Os que mais ficaram rápidos", "Maior ganho de tempo em relação à rodada anterior.")}
${blocoCommits(d.commits, d.repoUrl)}
${caixa(
  "📎 Evidências",
  `<p style="margin:0 0 6px 0;font-size:13px;">Cada cenário tem a evidência no passo de validação: a foto da tela ou, quando a validação é no banco de dados, a ficha com os dados conferidos. Quem falhou tem também o vídeo e a massa usada.</p>
${d.linkPagina ? `<p style="margin:0 0 6px 0;"><a href="${esc(d.linkPagina)}" style="color:#2563eb;font-weight:700;">📊 Abrir o relatório com TODOS os cenários e suas evidências</a></p>` : ""}
<p style="margin:0;font-size:12px;"><a href="${esc(d.runUrl)}" style="color:#2563eb;">Ver a rodada no GitHub Actions</a> · <a href="${KANBAN_URL}" style="color:#2563eb;">Kanban</a></p>`
)}
<p style="margin:8px 0 0 0;font-size:11px;color:#94a3b8;">E-mail automático do CI (issue #157). Só a última rodada de uma sequência de pushes manda e-mail.</p>
</div>`;
}

/**
 * Página publicada: o resumo do e-mail + a LISTA de cenários.
 *
 * Pedido do Cadu (07/dez/2026, issue #159): com todas as fotos abertas a
 * página ficava longa e cansativa. Agora é uma lista só com os títulos:
 *   clicar no título  -> abre os passos do BDD (Dado/Quando/Então);
 *   clicar no passo de validação (marcado com 📷) -> mostra a evidência.
 * Só HTML (<details>), sem JavaScript; as imagens só carregam quando abertas.
 */
function htmlEvidencia(e) {
  if (e.tipo === "video") return `<p style="margin:6px 0;"><a href="${esc(e.url)}" target="_blank">🎥 Ver o vídeo do passo a passo até a falha</a></p>`;
  return `<a href="${esc(e.url)}" target="_blank" title="Abrir em tamanho real"><img src="${esc(e.url)}" loading="lazy" alt="evidência" style="max-width:100%;border:1px solid #cbd5e1;border-radius:6px;margin:6px 0;"></a>`;
}

function htmlCenario(c, d) {
  const comp = d.comparacao.find((x) => x.chave === c.chave);
  const issue = d.issues.find((i) => i.chave === c.chave);
  const icone = c.status === "falhou" ? "❌" : c.status === "pulado" ? "⏭️" : c.instavel ? "⚠️" : "✅";
  const evs = c.evidenciaUrls || [];
  const iconePasso = { passed: "✅", failed: "❌", skipped: "⏭️", undefined: "❔", pending: "⏸️" };

  const passos = (c.passos || [])
    .map((p, i) => {
      const daqui = evs.filter((e) => e.passo === i && e.tipo === "imagem");
      const tabela = (p.tabela || []).length
        ? `<div style="font-family:monospace;font-size:11px;color:#475569;margin:2px 0 0 22px;">${p.tabela.map((l) => `| ${esc(l)} |`).join("<br>")}</div>`
        : "";
      const linha = `${iconePasso[p.status] || "•"} <b>${esc(p.palavra)}</b> ${esc(p.texto)}`;
      if (!daqui.length) return `<li style="list-style:none;margin:3px 0;font-size:13px;">${linha}${tabela}</li>`;
      return `<li style="list-style:none;margin:3px 0;font-size:13px;"><details><summary style="cursor:pointer;">${linha} <span style="color:#2563eb;font-weight:600;">📷 ver evidência</span></summary>${tabela}${daqui.map(htmlEvidencia).join("")}</details></li>`;
    })
    .join("");

  // Evidência sem passo conhecido (ex.: falha num gancho antes do 1o passo) e vídeo.
  const soltas = evs.filter((e) => e.passo === null || e.passo === undefined || e.tipo === "video");
  const extras = [
    c.erro ? `<pre style="white-space:pre-wrap;font-size:11px;color:${VERMELHO};background:#fef2f2;padding:6px;border-radius:4px;margin:6px 0;">${esc(c.erro.slice(0, 1200))}</pre>` : "",
    soltas.map(htmlEvidencia).join(""),
    issue ? `<p style="margin:4px 0;font-size:12px;">🐞 <a href="${esc(issue.url)}">Issue #${issue.numero}</a></p>` : "",
  ].join("");

  return `<details style="border-top:1px solid #e2e8f0;padding:6px 8px;"${c.status === "falhou" ? " open" : ""}>
<summary style="cursor:pointer;font-size:14px;">${icone} ${esc(c.nome)} <span style="color:${CINZA};font-size:11px;">· ${esc(c.feature)} · ${esc(c.rodada)} · ${tempo(c.duracaoS)}${comp ? " " + delta(comp.diferenca, comp.anterior) : ""}</span></summary>
<ul style="margin:6px 0 4px 0;padding-left:8px;">${passos || `<li style="list-style:none;font-size:12px;color:${CINZA};">(passos não disponíveis)</li>`}</ul>${extras}
</details>`;
}

function montarPagina(d) {
  const ordem = { falhou: 0, pulado: 1, passou: 2 };
  const lista = [...d.cenarios]
    .sort((a, b) => ordem[a.status] - ordem[b.status] || a.rodada.localeCompare(b.rodada) || a.feature.localeCompare(b.feature))
    .map((c) => htmlCenario(c, d))
    .join("");
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(assunto(d.ambiente, d.passou))}</title></head>
<body style="margin:0;background:#f8fafc;">${montarEmail({ ...d, linkPagina: null })}
<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:1000px;margin:0 auto;padding:0 16px 32px 16px;">
<h2 style="font-size:17px;margin-bottom:4px;">Todos os cenários (${d.cenarios.length})</h2>
<p style="margin:0 0 10px 0;font-size:12px;color:${CINZA};">Clique no título para ver os passos do teste. Clique no passo marcado com 📷 para ver a evidência.</p>
<div style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;">${lista}</div>
</div></body></html>`;
}

module.exports = { assunto, ambienteDaBranch, montarEmail, montarPagina, tempo, KANBAN_URL };
