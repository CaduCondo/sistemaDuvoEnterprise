import type { NextApiRequest, NextApiResponse } from "next";
import { criarClienteSupabaseAdmin } from "@/lib/supabaseServidor";
import { exigirSessao } from "@/lib/apiAuth";
import { escolherProvedor, documentoDoInquilino } from "@/lib/consultaCredito";
import {
  podeConsultar,
  paraTela,
  executarConsulta,
  adotarConsultasSoltas,
  CAMPOS_HISTORICO,
} from "@/lib/consultaCreditoServidor";

/**
 * Consulta de crédito de um inquilino JÁ SALVO (issue #154).
 *
 *   GET  /api/tenants/:id/credit-check  -> pode consultar? + consultas já feitas
 *   POST /api/tenants/:id/credit-check  -> faz uma consulta nova (PAGA)
 *
 * Para o formulário de Novo Inquilino (ainda sem id) existe /api/credit-check.
 * Quem pode: só as pessoas da tabela `credit_check_authorized_users`. Qualquer
 * outro usuário recebe 403 -- esconder o botão na tela não basta.
 * A regra em si mora em src/lib/consultaCreditoServidor.ts.
 */

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Método não permitido" });
  }

  const sessao = await exigirSessao(req, res);
  if (!sessao) return;

  const tenantId = String(req.query.id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(tenantId)) {
    return res.status(400).json({ error: "Inquilino inválido." });
  }

  const supabase = criarClienteSupabaseAdmin();

  try {
    if (!(await podeConsultar(sessao.userId))) {
      return res.status(403).json({ error: "Você não tem permissão para consultar crédito." });
    }

    const { data: inquilino, error: erroInquilino } = await supabase
      .from("tenants")
      .select("id, document_type, document, cpf")
      .eq("id", tenantId)
      .maybeSingle();
    if (erroInquilino) throw new Error(erroInquilino.message);
    if (!inquilino) return res.status(404).json({ error: "Inquilino não encontrado." });

    const { tipo, documento } = documentoDoInquilino(inquilino);

    if (req.method === "POST") {
      // O documento consultado é sempre o que está SALVO no cadastro.
      return await executarConsulta(res, {
        userId: sessao.userId,
        tipo,
        documento,
        tenantId,
        consentimento: req.body?.consentimento,
      });
    }

    // GET: consultas feitas no Novo Inquilino com este documento passam a ser dele.
    await adotarConsultasSoltas(tenantId, tipo, documento);

    const { data: historico, error: erroHistorico } = await supabase
      .from("credit_checks")
      .select(CAMPOS_HISTORICO)
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(20);
    if (erroHistorico) throw new Error(erroHistorico.message);

    return res.status(200).json({
      permitido: true,
      fornecedorConfigurado: !!escolherProvedor(),
      consultas: (historico ?? []).map(paraTela),
    });
  } catch (erro: any) {
    console.error("[credit-check] Erro:", erro?.message);
    return res.status(500).json({ error: "Não foi possível concluir a consulta. Tente de novo." });
  }
}
