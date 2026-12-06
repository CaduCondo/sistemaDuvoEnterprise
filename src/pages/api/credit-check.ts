import type { NextApiRequest, NextApiResponse } from "next";
import { exigirSessao } from "@/lib/apiAuth";
import { escolherProvedor } from "@/lib/consultaCredito";
import { podeConsultar, executarConsulta } from "@/lib/consultaCreditoServidor";

/**
 * Consulta de crédito no formulário de NOVO INQUILINO (issue #154) -- o
 * inquilino ainda não foi salvo, então a consulta é feita pelo CPF/CNPJ
 * digitado. Pedido do Cadu (06/dez/2026): "no novo inquilino é essencial".
 *
 *   GET  /api/credit-check  -> este usuário pode consultar?
 *   POST /api/credit-check  { tipoDocumento: "cpf"|"cnpj", documento, consentimento: true }
 *
 * A consulta fica guardada sem inquilino e é ligada a ele quando o cadastro
 * (já salvo) for aberto -- ver adotarConsultasSoltas.
 */

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Método não permitido" });
  }

  const sessao = await exigirSessao(req, res);
  if (!sessao) return;

  try {
    if (!(await podeConsultar(sessao.userId))) {
      return res.status(403).json({ error: "Você não tem permissão para consultar crédito." });
    }

    if (req.method === "GET") {
      return res.status(200).json({ permitido: true, fornecedorConfigurado: !!escolherProvedor(), consultas: [] });
    }

    const tipo = req.body?.tipoDocumento === "cnpj" ? "cnpj" : "cpf";
    return await executarConsulta(res, {
      userId: sessao.userId,
      tipo,
      documento: String(req.body?.documento ?? ""),
      tenantId: null,
      consentimento: req.body?.consentimento,
    });
  } catch (erro: any) {
    console.error("[credit-check] Erro:", erro?.message);
    return res.status(500).json({ error: "Não foi possível concluir a consulta. Tente de novo." });
  }
}
