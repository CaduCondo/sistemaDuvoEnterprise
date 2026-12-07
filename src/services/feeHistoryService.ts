import { getSessionToken } from "./authService";
import type { TipoTaxa } from "@/lib/historicoTaxas";

/**
 * Histórico anual de pagamento das Taxas Adm e Ger (issue #156) -- lado da
 * tela. Tudo passa pela rota /api/fee-history, que confere o perfil no
 * servidor; a tela nunca fala direto com a tabela fee_payment_history.
 */

export interface HistoricoTaxaAno {
  ano: number;
  tipo: TipoTaxa;
  /** Valor pago em cada mês (índice 0 = Janeiro); null = não registrado. */
  pagos: (number | null)[];
  /** Quanto o sistema calcula hoje para cada mês (muda com pagamentos atrasados). */
  sistemaHoje: number[];
}

async function chamar(metodo: "GET" | "PUT", url: string, corpo?: unknown): Promise<HistoricoTaxaAno> {
  const token = getSessionToken();
  const resposta = await fetch(url, {
    method: metodo,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(dados?.error || "Não foi possível carregar o histórico das taxas.");
  return dados as HistoricoTaxaAno;
}

export function buscarHistoricoTaxa(tipo: TipoTaxa, ano: number) {
  return chamar("GET", `/api/fee-history?tipo=${tipo}&ano=${ano}`);
}

export function salvarHistoricoTaxa(tipo: TipoTaxa, ano: number, pagos: (number | null)[]) {
  return chamar("PUT", "/api/fee-history", { tipo, ano, pagos });
}

/** Este usuário pode abrir o histórico? (só pessoas liberadas -- #156) */
export async function podeVerHistoricoTaxas(): Promise<boolean> {
  try {
    const token = getSessionToken();
    const resposta = await fetch("/api/fee-history?verificar=1", {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!resposta.ok) return false;
    const dados = await resposta.json().catch(() => ({}));
    return dados?.permitido === true;
  } catch {
    return false;
  }
}
