// Formato padrão de resultado de uma "seção" do relatório do CI (auditoria
// de testes, 28/dez/2026). Todo tipo de teste (segurança, carga, API...)
// grava um JSON neste formato; o gerador de relatório só lê esses JSONs.
// Assim o mesmo relatório serve para outros projetos.
//
// status: "passou" | "falhou" | "aviso" | "nao-rodou" | "cancelado-por-limite" | "nao-se-aplica"
const STATUS = ["passou", "falhou", "aviso", "nao-rodou", "cancelado-por-limite", "nao-se-aplica"];

function criarSecao({ secao, titulo, status, resumo, numeros = {}, detalhes = [] }) {
  if (!STATUS.includes(status)) throw new Error(`status inválido: ${status}`);
  return {
    secao, titulo, status, resumo, numeros, detalhes,
    ambiente: process.env.CI_AMBIENTE || "DEV",
    commit: process.env.GITHUB_SHA || "",
    run: process.env.GITHUB_RUN_ID && process.env.GITHUB_REPOSITORY
      ? `https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : "",
  };
}

module.exports = { criarSecao, STATUS };
