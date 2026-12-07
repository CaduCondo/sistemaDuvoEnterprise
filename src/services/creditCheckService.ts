import { getSessionToken } from "./authService";
import type { ResultadoConsultaCredito } from "@/lib/consultaCredito";

/**
 * Consulta de crédito do inquilino (issue #154) -- lado da tela.
 * Tudo passa pela rota /api/tenants/:id/credit-check, que confere quem está
 * pedindo. A tela nunca fala direto com as tabelas de consulta.
 */

export interface ConsultaCredito {
  id: string;
  criadaEm: string;
  tipoDocumento: "cpf" | "cnpj";
  documento: string;
  fornecedor: string;
  consultadoPor: string | null;
  resultado: ResultadoConsultaCredito;
}

export interface SituacaoConsultaCredito {
  /** false = este usuário não pode consultar; a tela não mostra nada. */
  permitido: boolean;
  fornecedorConfigurado: boolean;
  consultas: ConsultaCredito[];
}

async function chamar(caminho: string, opcoes: RequestInit = {}) {
  const token = getSessionToken();
  const resposta = await fetch(caminho, {
    ...opcoes,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const dados = await resposta.json().catch(() => ({}));
  return { status: resposta.status, ok: resposta.ok, dados };
}

/**
 * Onde consultar: inquilino já salvo (pelo id) ou Novo Inquilino (pelo
 * documento digitado, ainda sem id -- issue #154).
 */
export type AlvoConsultaCredito =
  | { tenantId: string }
  | { tipoDocumento: "cpf" | "cnpj"; documento: string };

function caminho(alvo: AlvoConsultaCredito): string {
  return "tenantId" in alvo ? `/api/tenants/${alvo.tenantId}/credit-check` : "/api/credit-check";
}

export async function buscarSituacaoConsultaCredito(alvo: AlvoConsultaCredito): Promise<SituacaoConsultaCredito> {
  const { status, ok, dados } = await chamar(caminho(alvo));
  if (status === 403 || status === 401) {
    return { permitido: false, fornecedorConfigurado: false, consultas: [] };
  }
  if (!ok) throw new Error(dados?.error || "Não foi possível carregar a consulta de crédito.");
  return dados as SituacaoConsultaCredito;
}

/** Faz a consulta (paga). Se o documento já foi consultado nas últimas 24h, devolve a consulta existente. */
export async function consultarCredito(
  alvo: AlvoConsultaCredito
): Promise<{ consulta: ConsultaCredito; jaExistia: boolean }> {
  const corpo =
    "tenantId" in alvo
      ? { consentimento: true }
      : { consentimento: true, tipoDocumento: alvo.tipoDocumento, documento: alvo.documento };
  const { status, ok, dados } = await chamar(caminho(alvo), {
    method: "POST",
    body: JSON.stringify(corpo),
  });
  if (status === 409 && dados?.consulta) return { consulta: dados.consulta, jaExistia: true };
  if (!ok) throw new Error(dados?.error || "Não foi possível fazer a consulta de crédito.");
  return { consulta: dados.consulta, jaExistia: false };
}
