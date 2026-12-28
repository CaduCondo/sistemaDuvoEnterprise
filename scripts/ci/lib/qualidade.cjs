// Seções de qualidade do relatório: lint, tipos e cobertura dos unitários.
const { criarSecao } = require("./secao.cjs");

// resultado: { codigo: número de saída, avisos?: n, erros?: n }
function secaoDeComando(secao, titulo, { codigo, avisos = 0, erros = 0 }) {
  return criarSecao({
    secao, titulo,
    status: codigo !== 0 ? "falhou" : avisos > 0 ? "aviso" : "passou",
    resumo: codigo !== 0 ? `falhou (${erros} erros)` : `${avisos} avisos, 0 erros`,
    numeros: { falhas: codigo !== 0 ? Math.max(erros, 1) : 0, avisos },
  });
}

// resumo = conteúdo de coverage-summary.json do Vitest
function secaoDeCobertura(resumo, { minimo = 0 } = {}) {
  const t = resumo && resumo.total;
  if (!t) return criarSecao({ secao: "unitarios-cobertura", titulo: "Unitários — cobertura", status: "nao-rodou", resumo: "sem relatório de cobertura" });
  const pct = (k) => Math.round(t[k].pct * 10) / 10;
  const baixa = pct("lines") < minimo;
  return criarSecao({
    secao: "unitarios-cobertura", titulo: "Unitários — cobertura",
    status: baixa ? "falhou" : "passou",
    resumo: `linhas ${pct("lines")}%, ramos ${pct("branches")}%, funções ${pct("functions")}% (regra de negócio: src/lib e src/services)`,
    numeros: { linhas: pct("lines"), ramos: pct("branches"), funcoes: pct("functions"), minimo, falhas: baixa ? 1 : 0 },
  });
}

module.exports = { secaoDeComando, secaoDeCobertura };
