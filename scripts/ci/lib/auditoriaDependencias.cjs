// Transforma a saída do `npm audit --json` numa seção do relatório.
// Regra (28/dez/2026): por enquanto "aviso" (não barra a rodada) se houver
// falha alta/crítica; quando as existentes forem corrigidas, passa a "falhou".
const { criarSecao } = require("./secao.cjs");

function secaoDeAuditoria(auditoria, { barrar = false } = {}) {
  const v = (auditoria && auditoria.metadata && auditoria.metadata.vulnerabilities) || null;
  if (!v) {
    return criarSecao({ secao: "seguranca-dependencias", titulo: "Segurança — dependências",
      status: "nao-rodou", resumo: "npm audit não devolveu resultado" });
  }
  const graves = (v.high || 0) + (v.critical || 0);
  const detalhes = Object.entries(auditoria.vulnerabilities || {})
    .filter(([, x]) => x.severity === "high" || x.severity === "critical")
    .map(([nome, x]) => ({ nome, status: "aviso", mensagem: `${x.severity}${x.fixAvailable ? " (há correção)" : ""}` }));
  return criarSecao({
    secao: "seguranca-dependencias",
    titulo: "Segurança — dependências",
    status: graves === 0 ? "passou" : barrar ? "falhou" : "aviso",
    resumo: `${v.critical || 0} críticas, ${v.high || 0} altas, ${v.moderate || 0} médias, ${v.low || 0} baixas`,
    numeros: { total: v.total || 0, falhas: barrar ? graves : 0, avisos: graves },
    detalhes,
  });
}

module.exports = { secaoDeAuditoria };
