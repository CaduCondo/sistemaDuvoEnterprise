import type { NextApiRequest, NextApiResponse } from "next";

/**
 * Serve a página de resumo dos testes do CI (gerada pelo
 * scripts/enviar-relatorio-email.js e guardada no bucket `uploads` do
 * Supabase Storage) por um link fixo e fácil de compartilhar --
 * https://duvoenterprise.com.br/api/ci-reports/{runId} -- em vez do link
 * direto e feio do Supabase, e sem depender de nenhum secret do GitHub
 * Actions (ver issue #75).
 *
 * Existe porque o Supabase Storage, por decisão deles (proteção contra
 * XSS/phishing hospedado no domínio deles), SEMPRE serve arquivo .html
 * como "Content-Type: text/plain" -- o navegador mostra o código fonte em
 * vez de renderizar a página, não importa o Content-Type que a gente
 * mande no upload. Essa rota busca o HTML no Storage e devolve de novo
 * com o Content-Type certo, a partir do nosso próprio domínio.
 *
 * ⚠️ Bug #75 (parte 2): o GitHub Actions sempre sobe o resumo.html pro
 * Supabase de DESENVOLVIMENTO (é o projeto configurado nos secrets do
 * GitHub, `secrets.NEXT_PUBLIC_SUPABASE_URL` -- ver .github/workflows/
 * smoke.yml). Só que em produção (Vercel), a variável
 * `NEXT_PUBLIC_SUPABASE_URL` aponta pro Supabase de PRODUÇÃO -- são dois
 * projetos diferentes. Por isso essa rota, rodando em produção, procurava
 * o arquivo no banco errado e sempre dava "não consegui buscar" (502).
 *
 * Corrigido usando uma variável própria (`CI_REPORTS_SUPABASE_URL`), que
 * deve apontar SEMPRE pro Supabase de desenvolvimento -- o mesmo projeto
 * de sempre, não é segredo (é só o endereço do projeto, igual
 * NEXT_PUBLIC_SUPABASE_URL já era público). Se essa variável não estiver
 * configurada na Vercel, cai de volta pro NEXT_PUBLIC_SUPABASE_URL de
 * sempre (comportamento antigo), pra não quebrar nada enquanto ela não é
 * adicionada.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    return res.status(405).send("Method not allowed");
  }

  const { runId } = req.query;
  const runIdStr = Array.isArray(runId) ? runId[0] : runId;

  // Só aceita o formato de um run id do GitHub Actions (número). Evita
  // que alguém use essa rota pra buscar qualquer outro caminho do bucket.
  if (!runIdStr || !/^\d+$/.test(runIdStr)) {
    return res.status(400).send("Run id inválido.");
  }

  // trim: variável salva com quebra de linha no fim quebrava o link (#194)
  const supabaseUrl = (
    process.env.CI_REPORTS_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || ""
  ).trim().replace(/\/+$/, "");
  if (!supabaseUrl) {
    return res.status(500).send("Configuração do servidor incompleta.");
  }

  const origemUrl = `${supabaseUrl}/storage/v1/object/public/uploads/ci-reports/${runIdStr}/resumo.html`;

  try {
    const resposta = await fetch(origemUrl);
    if (!resposta.ok) {
      return res
        .status(resposta.status === 404 ? 404 : 502)
        .send(
          resposta.status === 404
            ? "Relatório não encontrado (link expirado ou run id errado)."
            : "Não consegui buscar o relatório agora. Tenta de novo em instantes."
        );
    }
    const html = await resposta.text();
    // Cada run id é único pra sempre (não é reaproveitado pelo GitHub), então
    // dá pra guardar em cache por bastante tempo sem risco de mostrar
    // conteúdo desatualizado.
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.status(200).send(html);
  } catch (erro) {
    console.error("[ci-reports] erro ao buscar o relatório:", erro);
    return res.status(502).send("Não consegui buscar o relatório agora. Tenta de novo em instantes.");
  }
}
