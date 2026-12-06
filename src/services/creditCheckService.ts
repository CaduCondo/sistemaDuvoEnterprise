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

export async function buscarSituacaoConsultaCredito(tenantId: string): Promise<SituacaoConsultaCredito> {
  const { status, ok, dados } = await chamar(`/api/tenants/${tenantId}/credit-check`);
  if (status === 403 || status === 401) {
    return { permitido: false, fornecedorConfigurado: false, consultas: [] };
  }
  if (!ok) throw new Error(dados?.error || "Não foi possível carregar a consulta de crédito.");
  return dados as SituacaoConsultaCredito;
}

/** Faz a consulta (paga). Se o documento já foi consultado nas últimas 24h, devolve a consulta existente. */
export async function consultarCredito(
  tenantId: string
): Promise<{ consulta: ConsultaCredito; jaExistia: boolean }> {
  const { status, ok, dados } = await chamar(`/api/tenants/${tenantId}/credit-check`, {
    method: "POST",
    body: JSON.stringify({ consentimento: true }),
  });
  if (status === 409 && dados?.consulta) return { consulta: dados.consulta, jaExistia: true };
  if (!ok) throw new Error(dados?.error || "Não foi possível fazer a consulta de crédito.");
  return { consulta: dados.consulta, jaExistia: false };
}
