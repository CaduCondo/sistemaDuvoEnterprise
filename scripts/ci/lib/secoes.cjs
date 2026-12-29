// Quadro de "seções" do relatório final do CI (auditoria dos testes,
// 28/dez/2026). Cada tipo de teste grava um JSON no formato de secao.cjs; aqui
// elas são lidas, completadas com as que não rodaram (cinza, nunca somem) e
// desenhadas igual em qualquer projeto.
const fs = require("node:fs");
const path = require("node:path");

// Seções fixas do relatório padrão, na ordem em que aparecem.
// `planejado`: ainda não existe neste projeto (aparece numa linha só).
const SECOES_PADRAO = [
  { id: "qualidade-lint", titulo: "Qualidade — lint" },
  { id: "qualidade-tipos", titulo: "Qualidade — tipos (TypeScript)" },
  { id: "unitarios-cobertura", titulo: "Unitários — cobertura" },
  { id: "seguranca-dependencias", titulo: "Segurança — dependências" },
  { id: "seguranca-segredos", titulo: "Segurança — segredos no código" },
  { id: "seguranca-rls", titulo: "Segurança — banco (RLS)" },
  { id: "integracao-api", titulo: "Integração — rotas de API", planejado: true },
  { id: "migrations", titulo: "Banco — migrations do zero", planejado: true },
  { id: "seguranca-zap", titulo: "Segurança — OWASP ZAP (DEV)", planejado: true },
  { id: "acessibilidade", titulo: "Acessibilidade", planejado: true },
  { id: "desempenho-web", titulo: "Desempenho — telas e rotas", planejado: true },
  { id: "carga", titulo: "Carga (só DEV)", planejado: true, soDev: true },
  { id: "stress", titulo: "Stress (só DEV)", planejado: true, soDev: true },
];

const ICONE = { passou: "✅", falhou: "❌", aviso: "⚠️", "nao-rodou": "⚪", "cancelado-por-limite": "⏸️", "nao-se-aplica": "➖" };
const TEXTO = { passou: "passou", falhou: "FALHOU", aviso: "aviso", "nao-rodou": "não rodou", "cancelado-por-limite": "cancelado por limite", "nao-se-aplica": "não se aplica" };

function carregarSecoes(pasta) {
  const achadas = [];
  const ler = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const nome of fs.readdirSync(dir)) {
      const p = path.join(dir, nome);
      if (fs.statSync(p).isDirectory()) ler(p);
      else if (nome.endsWith(".json")) {
        try {
          const s = JSON.parse(fs.readFileSync(p, "utf8"));
          if (s && s.secao && s.status) achadas.push(s);
        } catch { /* arquivo que não é seção: ignora */ }
      }
    }
  };
  ler(pasta);
  return achadas;
}

// Monta a lista final: as que rodaram + as fixas que faltam (cinza).
function montarQuadro(recebidas, { ambiente = "DEV" } = {}) {
  const linhas = [];
  const planejadas = [];
  for (const def of SECOES_PADRAO) {
    const dessa = recebidas.filter((s) => s.secao === def.id);
    if (dessa.length) {
      for (const s of dessa) {
        const rotulo = dessa.length > 1 && s.ambiente ? `${def.titulo} (${s.ambiente})` : def.titulo;
        linhas.push({ id: def.id, titulo: rotulo, status: s.status, resumo: s.resumo || "" });
      }
    } else if (def.planejado) {
      planejadas.push(def.soDev && ambiente === "PROD" ? `${def.titulo} (não se aplica a PROD)` : def.titulo);
    } else {
      linhas.push({ id: def.id, titulo: def.titulo, status: "nao-rodou", resumo: "não gerou resultado nesta rodada" });
    }
  }
  return { linhas, planejadas };
}

const temFalha = (recebidas) => recebidas.some((s) => s.status === "falhou");

function resumoMd(quadro) {
  const l = quadro.linhas.map((x) => `- ${ICONE[x.status] || "•"} **${x.titulo}:** ${TEXTO[x.status] || x.status}${x.resumo ? ` — ${x.resumo}` : ""}`);
  if (quadro.planejadas.length) l.push(`- 🗓️ **Ainda não implementados:** ${quadro.planejadas.join("; ")}`);
  return ["### Seções do relatório padrão", "", ...l].join("\n");
}

const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const COR = { passou: "#16a34a", falhou: "#dc2626", aviso: "#d97706" };

function blocoHtml(quadro) {
  const linhas = quadro.linhas.map((x) => `<tr><td style="padding:3px 8px 3px 0;font-size:12px;">${ICONE[x.status] || "•"} ${esc(x.titulo)}</td><td style="padding:3px 0;font-size:12px;text-align:right;color:${COR[x.status] || "#64748b"};">${esc(TEXTO[x.status] || x.status)}${x.resumo ? ` <span style="color:#64748b;">— ${esc(x.resumo)}</span>` : ""}</td></tr>`).join("");
  const plan = quadro.planejadas.length ? `<p style="margin:8px 0 0 0;font-size:11px;color:#64748b;">🗓️ Ainda não implementados: ${esc(quadro.planejadas.join("; "))}</p>` : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;margin:0 0 14px 0;"><tr><td style="padding:14px 16px;"><p style="margin:0 0 8px 0;font-size:14px;font-weight:700;">🛡️ Qualidade, segurança e outros testes</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${linhas}</table>${plan}</td></tr></table>`;
}

module.exports = { SECOES_PADRAO, carregarSecoes, montarQuadro, temFalha, resumoMd, blocoHtml };
