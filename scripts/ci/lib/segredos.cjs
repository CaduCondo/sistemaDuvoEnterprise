// Seção "segredos no código" a partir dos relatórios do Gitleaks.
// - arquivos de hoje (atual): achado => "falhou" (barra a rodada);
// - histórico antigo: achado => "aviso" (não dá para desfazer sem reescrever
//   o histórico; o que importa é trocar a chave -- ver issue de rotação).
const { criarSecao } = require("./secao.cjs");

function secaoDeSegredos({ atuais, historico }) {
  const a = atuais || [];
  const h = (historico || []).filter(x => !a.some(y => y.Fingerprint === x.Fingerprint));
  const detalhe = (x, status) => ({ nome: x.RuleID, status, mensagem: `${x.File}:${x.StartLine} (${(x.Commit || "").slice(0, 7)})` });
  return criarSecao({
    secao: "seguranca-segredos",
    titulo: "Segurança — segredos no código",
    status: a.length ? "falhou" : h.length ? "aviso" : "passou",
    resumo: `${a.length} nos arquivos atuais, ${h.length} só no histórico antigo`,
    numeros: { total: a.length + h.length, falhas: a.length, avisos: h.length },
    detalhes: [...a.slice(0, 20).map(x => detalhe(x, "falhou")), ...h.slice(0, 20).map(x => detalhe(x, "aviso"))],
  });
}

module.exports = { secaoDeSegredos };
