import type { NextApiResponse } from "next";
import { criarClienteSupabaseAdmin } from "./supabaseServidor";
import { documentoValido, mascararDocumento, somenteDigitos, type TipoDocumento } from "./documentoFiscal";
import { escolherProvedor, consultaRecente, ErroFornecedorConsulta, HORAS_ENTRE_CONSULTAS } from "./consultaCredito";

/**
 * Consulta de crédito (issue #154) -- a parte do SERVIDOR que as duas rotas
 * usam:
 *   /api/credit-check               (Novo Inquilino: ainda não tem id, consulta pelo documento digitado)
 *   /api/tenants/[id]/credit-check  (inquilino já salvo)
 * A regra mora aqui uma vez só; as rotas só cuidam de ler o pedido.
 */

export const CAMPOS_HISTORICO =
  "id, created_at, document_type, document, provider, requested_by_name, score, has_restrictions, summary";

/** Só as pessoas da tabela credit_check_authorized_users (Carlos, Debora, Cadu). */
export async function podeConsultar(userId: string): Promise<boolean> {
  const { data, error } = await criarClienteSupabaseAdmin()
    .from("credit_check_authorized_users")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return !!data;
}

/** Formato que vai para a tela: o documento sai mascarado. */
export function paraTela(linha: any) {
  return {
    id: linha.id,
    criadaEm: linha.created_at,
    tipoDocumento: linha.document_type,
    documento: mascararDocumento(linha.document_type, linha.document),
    fornecedor: linha.provider,
    consultadoPor: linha.requested_by_name,
    resultado: linha.summary,
  };
}

/** Última consulta feita para este documento (de qualquer inquilino ou de nenhum). */
async function ultimaDoDocumento(tipo: TipoDocumento, documento: string) {
  const { data, error } = await criarClienteSupabaseAdmin()
    .from("credit_checks")
    .select(CAMPOS_HISTORICO)
    .eq("document_type", tipo)
    .eq("document", documento)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/**
 * Faz a consulta e responde a requisição. `tenantId` vazio = Novo Inquilino
 * (a consulta fica só com o documento e é "adotada" quando o inquilino é
 * aberto depois de salvo -- ver adotarConsultasSoltas).
 */
export async function executarConsulta(
  res: NextApiResponse,
  params: {
    userId: string;
    tipo: TipoDocumento;
    documento: string;
    tenantId: string | null;
    consentimento: unknown;
  }
) {
  const { userId, tipo, tenantId } = params;
  const documento = somenteDigitos(params.documento);

  // LGPD: sem a autorização do inquilino, não consulta.
  if (params.consentimento !== true) {
    return res.status(400).json({ error: "Marque que o inquilino autoriza a consulta de crédito." });
  }

  if (!documentoValido(tipo, documento)) {
    return res.status(400).json({
      error: `${tipo.toUpperCase()} inválido. Confira o número antes de consultar.`,
    });
  }

  // Mesmo documento consultado há menos de 24h: não paga de novo.
  const ultima = await ultimaDoDocumento(tipo, documento);
  if (consultaRecente(ultima?.created_at)) {
    return res.status(409).json({
      error: `Este ${tipo.toUpperCase()} já foi consultado nas últimas ${HORAS_ENTRE_CONSULTAS} horas. Veja o resultado.`,
      consulta: paraTela(ultima),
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
      erro instanceof ErroFornecedorConsulta ? erro.message : "Serviço de consulta indisponível, tente mais tarde.";
    return res.status(502).json({ error: mensagem });
  }

  const supabase = criarClienteSupabaseAdmin();
  const { data: usuario } = await supabase.from("system_users").select("name").eq("id", userId).maybeSingle();

  const { data: salva, error } = await supabase
    .from("credit_checks")
    .insert({
      tenant_id: tenantId,
      document_type: tipo,
      document: documento,
      provider: provedor.nome,
      consent_confirmed: true,
      requested_by: userId,
      requested_by_name: usuario?.name ?? null,
      score: resposta.resultado.score,
      has_restrictions: resposta.resultado.temRestricao,
      summary: resposta.resultado,
      raw_response: resposta.bruto as any,
    })
    .select(CAMPOS_HISTORICO)
    .single();
  if (error) throw new Error(error.message);

  return res.status(201).json({ consulta: paraTela(salva) });
}

/**
 * Consultas feitas no Novo Inquilino (sem tenant_id) com o mesmo documento
 * deste inquilino passam a ser dele. Assim, quem consultou antes de salvar
 * vê o botão "Resultado da Consulta de Crédito" ao abrir o cadastro.
 */
export async function adotarConsultasSoltas(tenantId: string, tipo: TipoDocumento, documento: string) {
  if (!documento) return;
  const { error } = await criarClienteSupabaseAdmin()
    .from("credit_checks")
    .update({ tenant_id: tenantId })
    .is("tenant_id", null)
    .eq("document_type", tipo)
    .eq("document", documento);
  if (error) throw new Error(error.message);
}
