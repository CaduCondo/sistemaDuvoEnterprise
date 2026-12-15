/**
 * SANITY (issue #157): descobre quais TELAS do sistema foram mexidas num
 * pacote (lista de arquivos alterados) e devolve as tags de página do BDD
 * correspondentes (@pagamentos, @locacoes...).
 *
 * O CI usa isso para rodar PRIMEIRO, na 2a rodada, os cenários das telas
 * mexidas -- é o "sanity": o caminho do que mudou, antes do resto.
 *
 * Arquivo que não é de nenhuma tela específica (Layout, componentes de ui,
 * package.json...) não escolhe nada: mexeu em tudo, então quem cobre é a
 * rodada completa inteira, sem atalho.
 */

// Cada regra: um pedaço do caminho do arquivo (sem maiúsculas) -> tags.
// A ordem não importa: um arquivo pode casar com várias regras.
const REGRAS = [
  { trechos: ["payment", "pagament", "recebiment", "calculopagamento", "edicaopix"], tags: ["@pagamentos"] },
  { trechos: ["paymentagreement", "acordo", "agreement"], tags: ["@acordo"] },
  { trechos: ["rental", "locac", "ajustevencimento", "periodo.ts", "assinatura"], tags: ["@locacoes"] },
  { trechos: ["contrato", "rentalcontract"], tags: ["@contrato"] },
  { trechos: ["tenant", "inquilin", "consultacredito", "creditcheck", "credit-check", "documentofiscal"], tags: ["@inquilinos"] },
  { trechos: ["propert", "imove", "propertycode"], tags: ["@imoveis"] },
  { trechos: ["pages/imovel", "components/public", "anuncio"], tags: ["@anuncioPublico"] },
  { trechos: ["deposit", "caucao", "caução"], tags: ["@caucoes"] },
  { trechos: ["termination", "rescis", "contractend", "totaldarescisao", "recibo"], tags: ["@rescisao"] },
  { trechos: ["financial", "financeiro", "adminfee", "isencao", "historicotaxas", "fee-history", "mesesfinanceiro", "dashboard", "painel"], tags: ["@financeiro"] },
  { trechos: ["location", "locais", "permissoeslocal"], tags: ["@locais"] },
  { trechos: ["auth", "login", "sessiontoken", "senha", "password"], tags: ["@autenticacao"] },
  { trechos: ["permission", "role-menu", "api/users", "usuario", "settings"], tags: ["@permissoesAdmin", "@permissoesFinanceiro", "@permissoesGestao"] },
];

// Só olhamos código do sistema e cenários de teste. Documentação, workflow,
// script de CI etc. não mudam o comportamento de nenhuma tela.
function contaParaSanity(arquivo) {
  return /^(src\/|e2e\/features\/|e2e\/step-definitions\/|e2e\/pages\/|supabase\/migrations\/)/.test(arquivo);
}

/** Lista de arquivos alterados -> lista ordenada de tags de página (sem repetir). */
function tagsAfetadas(arquivos) {
  const tags = new Set();
  for (const bruto of arquivos || []) {
    const arquivo = String(bruto).trim();
    if (!arquivo || !contaParaSanity(arquivo)) continue;
    const minusculo = arquivo.toLowerCase();
    for (const regra of REGRAS) {
      if (regra.trechos.some((t) => minusculo.includes(t))) {
        regra.tags.forEach((t) => tags.add(t));
      }
    }
  }
  return [...tags].sort();
}

/**
 * Tags -> as duas expressões que o Cucumber entende:
 *   sanity:   '@sistemaCompleto and (@a or @b)'
 *   restante: '@sistemaCompleto and not (@a or @b)'
 * Sem tag nenhuma, não há sanity e o restante é a rodada inteira.
 */
function expressoesSanity(tags) {
  if (!tags || tags.length === 0) {
    return { sanity: "", restante: "@sistemaCompleto" };
  }
  const grupo = `(${tags.join(" or ")})`;
  return {
    sanity: `@sistemaCompleto and ${grupo}`,
    restante: `@sistemaCompleto and not ${grupo}`,
  };
}

module.exports = { tagsAfetadas, expressoesSanity, REGRAS };
