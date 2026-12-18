/**
 * Assinatura digital do contrato de locação (issue #180).
 *
 * POR QUE EXISTE UMA "TOMADA" ÚNICA
 *
 * Em 10/dez/2026 o Cadu pediu para deixar prontos os 3 provedores
 * (Clicksign, DocuSign e Autentique) e escolher um deles depois. Cada um tem
 * um jeito diferente de conversar (Clicksign: REST/JSON:API; DocuSign: REST
 * com JWT; Autentique: GraphQL). O resto do sistema (rotas, telas, banco) só
 * conhece a interface `ProvedorAssinatura` abaixo. Trocar de provedor é só
 * mudar a escolha em Configurações > Assinatura -- nada mais muda.
 */

export type NomeProvedor = "clicksign" | "docusign" | "autentique" | "simulado";

export const PROVEDORES: NomeProvedor[] = ["clicksign", "docusign", "autentique", "simulado"];

/**
 * Provedores que APARECEM na tela. Em 15/dez/2026 o Cadu criou conta na
 * Clicksign e o foco passou a ser ela. DocuSign e Autentique continuam
 * prontos no código (mesma interface, com testes), só não aparecem na tela:
 * para voltar a mostrar, é só incluir o nome aqui.
 */
export const PROVEDORES_NA_TELA: NomeProvedor[] = ["clicksign"];

export const NOME_NA_TELA: Record<NomeProvedor, string> = {
  clicksign: "Clicksign",
  docusign: "DocuSign",
  autentique: "Autentique",
  simulado: "Simulado (só para testes)",
};

/* Lista de campos usada pela tela E pelo servidor (fica aqui porque este arquivo não usa nada só-de-servidor). */
/** Campos de cada provedor na tela (todos guardados criptografados). */
export const CAMPOS_CREDENCIAIS: Record<Exclude<NomeProvedor, "simulado">, { campo: string; rotulo: string; multilinha?: boolean; opcional?: boolean }[]> = {
  clicksign: [
    { campo: "token", rotulo: "Access Token" },
    { campo: "hmacSecret", rotulo: "HMAC SHA256 Secret do webhook", opcional: true },
  ],
  docusign: [
    { campo: "integrationKey", rotulo: "Integration Key" },
    { campo: "userId", rotulo: "API Username (User ID)" },
    { campo: "accountId", rotulo: "API Account ID" },
    { campo: "privateKey", rotulo: "Chave privada RSA", multilinha: true },
    { campo: "hmacSecret", rotulo: "Chave HMAC do Connect", opcional: true },
  ],
  autentique: [
    { campo: "token", rotulo: "Token da API" },
    { campo: "hmacSecret", rotulo: "Segredo do webhook", opcional: true },
  ],
};

/** Papel de quem assina -- vira a "qualificação" no provedor quando ele suporta. */
export type PapelSignatario = "locador" | "locatario" | "testemunha";

/** Por onde a pessoa recebe o link para assinar. */
export type CanalEnvio = "email" | "whatsapp";

export interface Signatario {
  nome: string;
  /** Obrigatório no canal e-mail; no WhatsApp é opcional. */
  email: string;
  /** Celular (DDD + número, só dígitos ou formatado). Obrigatório no canal WhatsApp. */
  telefone?: string | null;
  canal?: CanalEnvio;
  /** Só números ou formatado; opcional (testemunha pode não ter). */
  cpf?: string | null;
  papel: PapelSignatario;
  /** Id do inquilino no cadastro (só para a tela montar o link "Cadastro Inquilino"). */
  tenantId?: string;
}

/** Situação de cada pessoa. */
export type SituacaoSignatario = "pendente" | "assinou" | "recusou";

/**
 * Situação do envelope (o "pacote" enviado para assinar), em português, igual
 * para os 3 provedores. É o que fica gravado em contract_signatures.status.
 */
export type SituacaoEnvelope =
  | "enviado" // ninguém assinou ainda
  | "parcial" // pelo menos 1 assinou, falta alguém
  | "assinado" // todos assinaram: o PDF assinado já pode ser baixado
  | "recusado" // alguém recusou
  | "cancelado" // cancelado (por nós ou pelo prazo)
  | "erro"; // não conseguimos enviar

export const SITUACAO_NA_TELA: Record<SituacaoEnvelope, string> = {
  enviado: "Enviado, aguardando assinaturas",
  parcial: "Assinado parcialmente",
  assinado: "Assinado por todos",
  recusado: "Recusado",
  cancelado: "Cancelado",
  erro: "Erro no envio",
};

/** Situações que não mudam mais (não adianta reconsultar). */
export function situacaoFinal(s: SituacaoEnvelope): boolean {
  return s === "assinado" || s === "recusado" || s === "cancelado" || s === "erro";
}

export interface PedidoEnvio {
  /** Nome que aparece no provedor, ex.: "Contrato - Fulano". */
  titulo: string;
  nomeArquivo: string;
  pdf: Buffer;
  signatarios: Signatario[];
  mensagem?: string;
}

/** Resultado do "disparar a solicitação de assinatura" (e-mail/WhatsApp para cada pessoa). */
export interface ResultadoNotificacao {
  ok: boolean;
  /** Texto pronto para a tela, em português simples. */
  mensagem: string;
  notificados?: number;
  total?: number;
}

export interface ResultadoEnvio {
  /** Id do envelope/documento no provedor -- é por ele que reconsultamos. */
  envelopeId: string;
  /** Id do documento dentro do envelope (Clicksign tem os dois). */
  documentoId?: string | null;
  /** Se o provedor precisa de um passo à parte para avisar as pessoas (Clicksign), o resultado dele. */
  notificacao?: ResultadoNotificacao;
  /** Resposta crua, guardada para investigar problema depois. */
  bruto?: unknown;
}

export interface SituacaoConsultada {
  situacao: SituacaoEnvelope;
  signatarios: { email: string; nome?: string; situacao: SituacaoSignatario }[];
  bruto?: unknown;
}

export interface ProvedorAssinatura {
  nome: NomeProvedor;
  /** Confere se o acesso informado funciona (botão "Testar conexão"). */
  testarConexao(): Promise<{ ok: boolean; detalhe: string }>;
  enviar(pedido: PedidoEnvio): Promise<ResultadoEnvio>;
  consultar(envelopeId: string, documentoId?: string | null): Promise<SituacaoConsultada>;
  /** PDF final, com as assinaturas. Só chamar quando a situação for "assinado". */
  baixarAssinado(envelopeId: string, documentoId?: string | null): Promise<Buffer>;
  cancelar(envelopeId: string, motivo: string): Promise<void>;
  /** (Re)dispara o aviso para quem ainda não assinou. Só existe nos provedores em que o envio não avisa sozinho. */
  notificar?(envelopeId: string, mensagem?: string): Promise<ResultadoNotificacao>;
  /**
   * Link TEMPORÁRIO (a Clicksign dá 5 minutos) para abrir o contrato como está agora no provedor:
   * o assinado, se já existe, senão o original. Não existe link permanente pela API.
   */
  linkAtual?(envelopeId: string, documentoId?: string | null): Promise<{ url: string; assinado: boolean }>;
}

/**
 * Erro "explicável" do provedor: a mensagem vai para a tela em português
 * simples (ex.: "Token recusado pela Clicksign").
 */
export class ErroProvedorAssinatura extends Error {
  constructor(
    mensagem: string,
    public readonly status?: number,
    public readonly detalhe?: unknown
  ) {
    super(mensagem);
    this.name = "ErroProvedorAssinatura";
  }
}

/** Junta pessoas que assinaram/recusaram na situação do envelope. */
export function situacaoPelasPessoas(
  pessoas: { situacao: SituacaoSignatario }[],
  extra?: { cancelado?: boolean; concluido?: boolean }
): SituacaoEnvelope {
  if (extra?.cancelado) return "cancelado";
  if (pessoas.some((p) => p.situacao === "recusou")) return "recusado";
  if (extra?.concluido) return "assinado";
  if (pessoas.length > 0 && pessoas.every((p) => p.situacao === "assinou")) return "assinado";
  if (pessoas.some((p) => p.situacao === "assinou")) return "parcial";
  return "enviado";
}

/** fetch com tempo limite: provedor fora do ar não pode travar a tela (mesma lição da #66). */
export async function fetchComTempo(url: string, init: RequestInit = {}, ms = 20_000): Promise<Response> {
  const controle = new AbortController();
  const t = setTimeout(() => controle.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controle.signal });
  } catch (e: any) {
    if (e?.name === "AbortError") throw new ErroProvedorAssinatura(`O provedor não respondeu em ${ms / 1000}s.`);
    throw new ErroProvedorAssinatura(`Não consegui falar com o provedor: ${e?.message || e}`);
  } finally {
    clearTimeout(t);
  }
}

/** Lê a resposta e transforma erro HTTP em mensagem simples. */
export async function lerResposta(resp: Response, provedor: string): Promise<any> {
  const texto = await resp.text();
  let corpo: any = null;
  try {
    corpo = texto ? JSON.parse(texto) : null;
  } catch {
    corpo = texto;
  }
  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      throw new ErroProvedorAssinatura(`${provedor} recusou o acesso (token/credencial inválida ou sem permissão).`, resp.status, corpo);
    }
    const motivo =
      corpo?.errors?.[0]?.detail ||
      corpo?.errors?.[0]?.message ||
      corpo?.message ||
      corpo?.error_description ||
      (typeof corpo === "string" ? corpo.slice(0, 200) : "");
    throw new ErroProvedorAssinatura(`${provedor} respondeu com erro ${resp.status}${motivo ? `: ${motivo}` : ""}.`, resp.status, corpo);
  }
  return corpo;
}

/** Celular brasileiro só com dígitos (DDD + número, 10 ou 11), sem o +55. Null se não for válido. */
export function celularNacional(tel?: string | null): string | null {
  let d = String(tel || "").replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? d : null;
}

/** Formata CPF como 000.000.000-00 (Clicksign exige assim). */
export function cpfFormatado(cpf?: string | null): string | null {
  const d = String(cpf || "").replace(/\D/g, "");
  if (d.length !== 11) return null;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}
