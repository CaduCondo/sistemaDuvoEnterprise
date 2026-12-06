import type { NextApiRequest, NextApiResponse } from "next";
import { criarClienteSupabaseAdmin } from "@/lib/supabaseServidor";
import { exigirSessao } from "@/lib/apiAuth";
import { documentoValido, mascararDocumento } from "@/lib/documentoFiscal";
import {
  escolherProvedor,
  consultaRecente,
  documentoDoInquilino,
  ErroFornecedorConsulta,
  HORAS_ENTRE_CONSULTAS,
} from "@/lib/consultaCredito";

/**
 * Consulta de crédito do inquilino (issue #154).
 *
 *   GET  /api/tenants/:id/credit-check  -> pode consultar? + consultas já feitas
 *   POST /api/tenants/:id/credit-check  -> faz uma consulta nova (PAGA)
 *
 * Quem pode: só as pessoas da tabela `credit_check_authorized_users`
 * (decisão do Cadu: Carlos D'Uvo, Debora D'Uvo e Cadu). Não é por perfil.
 * Qualquer outro usuário recebe 403 -- esconder o botão na tela não basta.
 *
 * As tabelas têm RLS sem política nenhuma: só esta rota (chave secreta)
 * lê e grava nelas. Ver supabase/migrations/20261206120000_consulta_credito.sql.
 */

const CAMPOS_HISTORICO =
  "id, created_at, document_type, document, provider, requested_by_name, score, has_restrictions, summary";

async function podeConsultar(userId: string): Promise<boolean> {
  const { data, error } = await criarClienteSupabaseAdmin()
    .from("credit_check_authorized_users")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return !!data;
}

function paraTela(linha: any) {
  return {
    id: linha.id,
    criadaEm: linha.created_at,
    tipoDocumento: linha.document_type,
    // Na tela basta saber qual documento foi; o número inteiro fica só no banco.
    documento: mascararDocumento(linha.document_type, linha.document),
    fornecedor: linha.provider,
    consultadoPor: linha.requested_by_name,
    resultado: linha.summary,
  };
}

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

    const { data: historico, error: erroHistorico } = await supabase
      .from("credit_checks")
      .select(CAMPOS_HISTORICO)
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(20);
    if (erroHistorico) throw new Error(erroHistorico.message);

    if (req.method === "GET") {
      return res.status(200).json({
        permitido: true,
        fornecedorConfigurado: !!escolherProvedor(),
        consultas: (historico ?? []).map(paraTela),
      });
    }

    // ---------------------------------------------------------------- POST
    // LGPD: sem a autorização do inquilino, não consulta. A tela já bloqueia
    // o botão, mas a regra vale aqui também.
    if (req.body?.consentimento !== true) {
      return res.status(400).json({ error: "Marque que o inquilino autoriza a consulta de crédito." });
    }

    const { tipo, documento } = documentoDoInquilino(inquilino);
    if (!documentoValido(tipo, documento)) {
      return res.status(400).json({
        error: `${tipo.toUpperCase()} do inquilino inválido. Corrija o cadastro antes de consultar.`,
      });
    }

    // Mesmo documento consultado há menos de 24h: não paga de novo.
    const ultimaDoMesmoDocumento = (historico ?? []).find(
      (h: any) => h.document === documento && h.document_type === tipo
    );
    if (consultaRecente(ultimaDoMesmoDocumento?.created_at)) {
      return res.status(409).json({
        error: `Este ${tipo.toUpperCase()} já foi consultado nas últimas ${HORAS_ENTRE_CONSULTAS} horas. Veja o resultado.`,
        consulta: paraTela(ultimaDoMesmoDocumento),
      });
    }

    const provedor = escolherProvedor();
    if (!provedor) {
      return res.status(503).json({
        error: "O serviço de consulta de crédito ainda não foi configurado. Nenhuma consulta foi cobrada.",
      });
    }

    let resposta;
    try {
      resposta = await provedor.consultar(tipo, documento);
    } catch (erro: any) {
      console.error("[credit-check] Fornecedor falhou:", erro?.message);
      const mensagem =
        erro instanceof ErroFornecedorConsulta
          ? erro.message
          : "Serviço de consulta indisponível, tente mais tarde.";
      return res.status(502).json({ error: mensagem });
    }

    const { data: usuario } = await supabase
      .from("system_users")
      .select("name")
      .eq("id", sessao.userId)
      .maybeSingle();

    const { data: salva, error: erroGravar } = await supabase
      .from("credit_checks")
      .insert({
        tenant_id: tenantId,
        document_type: tipo,
        document: documento,
        provider: provedor.nome,
        consent_confirmed: true,
        requested_by: sessao.userId,
        requested_by_name: usuario?.name ?? null,
        score: resposta.resultado.score,
        has_restrictions: resposta.resultado.temRestricao,
        summary: resposta.resultado,
        raw_response: resposta.bruto as any,
      })
      .select(CAMPOS_HISTORICO)
      .single();
    if (erroGravar) throw new Error(erroGravar.message);

    return res.status(201).json({ consulta: paraTela(salva) });
  } catch (erro: any) {
    console.error("[credit-check] Erro:", erro?.message);
    return res.status(500).json({ error: "Não foi possível concluir a consulta. Tente de novo." });
  }
}
