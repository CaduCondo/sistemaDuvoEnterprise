import { getSessionToken } from "./authService";
import type { CanalEnvio, NomeProvedor, PapelSignatario, SituacaoEnvelope } from "@/lib/assinatura/tipos";

/**
 * Assinatura digital (issue #180) -- lado da tela. Tudo passa pelas rotas de
 * servidor; a tela nunca vê token de provedor nem fala com as tabelas.
 */

async function chamar(caminho: string, opcoes: RequestInit = {}) {
  const token = getSessionToken();
  const resposta = await fetch(caminho, {
    ...opcoes,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(dados?.error || `Erro ${resposta.status}`);
  return dados;
}

export interface ResumoConfigAssinatura {
  provedor: NomeProvedor | null;
  sandbox: boolean;
  preenchidos: Record<string, Record<string, boolean>>;
  completos: Record<NomeProvedor, boolean>;
  credenciaisIlegiveis: boolean;
  webhooks: Record<NomeProvedor, string>;
  simuladoPermitido: boolean;
  provedoresNaTela: NomeProvedor[];
}

export const buscarConfigAssinatura = (): Promise<ResumoConfigAssinatura> => chamar("/api/assinatura/configuracao");

export const salvarConfigAssinatura = (corpo: {
  provedor: NomeProvedor | null;
  sandbox: boolean;
  credenciais?: Record<string, Record<string, string>>;
  limpar?: string[];
}): Promise<ResumoConfigAssinatura> => chamar("/api/assinatura/configuracao", { method: "PUT", body: JSON.stringify(corpo) });

export const testarConexaoAssinatura = (provedor: NomeProvedor): Promise<{ ok: boolean; detalhe: string }> =>
  chamar("/api/assinatura/testar", { method: "POST", body: JSON.stringify({ provedor }) });

export interface SignatarioTela {
  nome: string;
  email: string;
  telefone?: string | null;
  canal?: CanalEnvio;
  cpf?: string | null;
  /** Id do inquilino no cadastro (só nos locatários): para o link "Cadastro Inquilino". */
  tenantId?: string;
  papel: PapelSignatario;
  situacao?: "pendente" | "assinou" | "recusou";
}

export interface EnvioAssinatura {
  id: string;
  provedor: NomeProvedor;
  sandbox: boolean;
  situacao: SituacaoEnvelope;
  signatarios: SignatarioTela[];
  anexoAssinadoId: string | null;
  anexoAssinado?: { id: string; name: string; url: string; type: string; category: string; uploadedAt: string } | null;
  erro: string | null;
  notificacao?: { ok: boolean; mensagem: string; notificados?: number; total?: number } | null;
  enviadoPor: string | null;
  criadoEm: string;
  atualizadoEm: string;
}

export interface SituacaoAssinaturaLocacao {
  provedor: NomeProvedor | null;
  provedorNome: string | null;
  sandbox: boolean;
  temContrato: boolean;
  podeEnviar: boolean;
  sugeridos: SignatarioTela[];
  envios: EnvioAssinatura[];
}

export const buscarAssinaturaLocacao = (rentalId: string): Promise<SituacaoAssinaturaLocacao> =>
  chamar(`/api/rentals/${rentalId}/assinatura`);

/** Link temporário (5 min) do contrato como está agora na plataforma: o assinado, se já existe. */
export const linkContratoAssinatura = (rentalId: string, envioId: string): Promise<{ url: string; assinado: boolean }> =>
  chamar(`/api/rentals/${rentalId}/assinatura`, { method: "POST", body: JSON.stringify({ acao: "link", envioId }) });

export const acaoAssinaturaLocacao = (
  rentalId: string,
  corpo: { acao: "enviar"; signatarios: SignatarioTela[]; mensagem?: string } | { acao: "atualizar" | "cancelar" | "notificar"; envioId: string }
): Promise<{ envio: EnvioAssinatura }> => chamar(`/api/rentals/${rentalId}/assinatura`, { method: "POST", body: JSON.stringify(corpo) });
