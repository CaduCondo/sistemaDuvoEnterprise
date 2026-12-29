// Avalia a segurança do banco (RLS) comparando com uma lista de exceções
// conhecidas, guardada num SECRET privado do GitHub (RLS_EXCECOES), porque o
// repositório é público e a lista seria um mapa do que está aberto. Regra (auditoria 28/dez/2026):
//  - exceção conhecida  => aviso (dívida documentada: issues #94 e #123);
//  - qualquer problema NOVO (tabela nova sem RLS, política nova aberta a
//    qualquer um) => falha. A lista só pode diminuir.
const { criarSecao } = require("./secao.cjs");

const ABERTOS = ["public", "anon"];
const verdadeiro = (x) => x === "true" || x === true;

// Devolve os problemas de uma tabela: "sem_rls", "leitura_aberta", "escrita_aberta".
function problemasDaTabela(t) {
  const p = [];
  if (!t.rls) p.push("sem_rls");
  for (const pol of t.politicas || []) {
    const papeis = String(pol.roles || "").replace(/[{}]/g, "").split(",");
    if (!papeis.some((r) => ABERTOS.includes(r))) continue;
    const abre = verdadeiro(pol.qual) || verdadeiro(pol.with_check);
    if (!abre) continue;
    if (pol.cmd === "SELECT") p.push("leitura_aberta");
    else if (pol.cmd === "ALL") p.push("leitura_aberta", "escrita_aberta");
    else p.push("escrita_aberta");
  }
  return [...new Set(p)];
}

function avaliarRls(tabelas, excecoes, { mostrarNomes = false } = {}) {
  const novos = [], conhecidos = [], resolvidos = [];
  for (const t of tabelas) {
    const achados = problemasDaTabela(t);
    const permitidos = (excecoes && excecoes[t.tabela]) || [];
    for (const a of achados) (permitidos.includes(a) ? conhecidos : novos).push({ tabela: t.tabela, problema: a });
    for (const a of permitidos) if (!achados.includes(a)) resolvidos.push({ tabela: t.tabela, problema: a });
  }
  for (const nome of Object.keys(excecoes || {})) {
    if (!tabelas.some((t) => t.tabela === nome)) for (const a of excecoes[nome]) resolvidos.push({ tabela: nome, problema: a });
  }
  const det = (lista, status, msg) => lista.map((x) => ({ nome: x.tabela, status, mensagem: `${x.problema}${msg}` }));
  return criarSecao({
    secao: "seguranca-rls",
    titulo: "Segurança — banco (RLS)",
    status: novos.length ? "falhou" : conhecidos.length ? "aviso" : "passou",
    resumo: `${novos.length} problemas novos, ${conhecidos.length} exceções conhecidas` +
      (resolvidos.length ? `, ${resolvidos.length} já corrigidas (tirar da lista)` : ""),
    numeros: { total: tabelas.length, falhas: novos.length, avisos: conhecidos.length, resolvidos: resolvidos.length },
    // Repositório e logs do Actions são públicos: sem nomes de tabela por padrão.
    detalhes: !mostrarNomes ? [] : [...det(novos, "falhou", " (NOVO)"), ...det(resolvidos, "passou", " (corrigido: remover da lista RLS_EXCECOES)"), ...det(conhecidos, "aviso", " (exceção conhecida)")],
  });
}

module.exports = { avaliarRls, problemasDaTabela };
