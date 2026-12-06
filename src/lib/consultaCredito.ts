import { somenteDigitos, type TipoDocumento } from "./documentoFiscal";

/**
 * Consulta de crédito do inquilino (issue #154) -- a parte que NÃO depende
 * de tela nem de banco: o formato do resultado e a escolha do fornecedor.
 *
 * POR QUE O FORNECEDOR FICA ISOLADO AQUI
 *
 * Em 06/dez/2026 o Cadu ainda estava escolhendo o serviço (Serasa via
 * revenda, Boa Vista, etc.). Cada fornecedor devolve um formato diferente;
 * o resto do sistema (rota de API, tela, banco) só conhece o formato
 * `ResultadoConsultaCredito` abaixo. Trocar ou ligar o fornecedor real é
 * escrever UM novo `ProvedorConsultaCredito` e registrá-lo em
 * `escolherProvedor` -- a tela não muda.
 *
 * QUAL FORNECEDOR É USADO
 *
 * Variável de ambiente `CREDIT_CHECK_PROVIDER` (no servidor, Vercel):
 *   - "simulado": resposta fictícia, de graça. Usado no DEV online e nos
 *                 testes automáticos -- teste NUNCA gasta consulta paga.
 *   - vazio:      nenhum fornecedor contratado ainda. A consulta responde
 *                 "serviço ainda não configurado" e nada é cobrado nem salvo.
 * Em PRODUÇÃO o simulado é recusado mesmo que alguém configure por engano
 * (ver `escolherProvedor`): dado inventado não pode virar decisão de aluguel.
 */

export interface PendenciaFinanceira {
  credor: string;
  valor: number;
  data: string; // AAAA-MM-DD
}

export interface Protesto {
  cartorio: string;
  valor: number;
  data: string;
}

export interface AcaoJudicial {
  descricao: string;
  data: string;
}

export interface ResultadoConsultaCredito {
  /** 0 a 1000, quando o fornecedor informa. */
  score: number | null;
  temRestricao: boolean;
  pendencias: PendenciaFinanceira[];
  protestos: Protesto[];
  chequesSemFundo: number;
  acoesJudiciais: AcaoJudicial[];
  /** Ex.: "Resultado SIMULADO -- dados fictícios". */
  observacao?: string;
}

export interface ProvedorConsultaCredito {
  /** Nome gravado em credit_checks.provider. */
  nome: string;
  consultar(tipo: TipoDocumento, documento: string): Promise<{ resultado: ResultadoConsultaCredito; bruto: unknown }>;
}

/** Erro "esperado" do fornecedor (fora do ar, sem saldo...) -- vira mensagem amigável na tela. */
export class ErroFornecedorConsulta extends Error {}

/**
 * Fornecedor de mentira, para DEV e testes. A resposta depende só do último
 * dígito do documento, para o teste saber o que esperar:
 *   - último dígito PAR   -> nada consta, score 850;
 *   - último dígito ÍMPAR -> com restrição: 2 pendências, 1 protesto, score 310.
 */
export const provedorSimulado: ProvedorConsultaCredito = {
  nome: "simulado",
  async consultar(tipo, documento) {
    const digitos = somenteDigitos(documento);
    const ultimo = Number(digitos[digitos.length - 1] ?? 0);
    const limpo = ultimo % 2 === 0;

    const resultado: ResultadoConsultaCredito = limpo
      ? {
          score: 850,
          temRestricao: false,
          pendencias: [],
          protestos: [],
          chequesSemFundo: 0,
          acoesJudiciais: [],
          observacao: "Resultado SIMULADO (ambiente de teste) -- dados fictícios.",
        }
      : {
          score: 310,
          temRestricao: true,
          pendencias: [
            { credor: "Banco Exemplo S.A.", valor: 1250.4, data: "2026-03-10" },
            { credor: "Loja Fictícia Ltda", valor: 389.9, data: "2026-07-22" },
          ],
          protestos: [{ cartorio: "1º Tabelião de Protesto (fictício)", valor: 2100, data: "2025-11-05" }],
          chequesSemFundo: tipo === "cnpj" ? 1 : 0,
          acoesJudiciais: [],
          observacao: "Resultado SIMULADO (ambiente de teste) -- dados fictícios.",
        };

    return { resultado, bruto: { simulado: true, tipo, resultado } };
  },
};

/** Produção de verdade = Vercel "production" (main). DEV online é "preview". */
function ehProducao(env: NodeJS.ProcessEnv): boolean {
  return env.VERCEL_ENV === "production";
}

/**
 * Devolve o fornecedor configurado, ou null se nenhum estiver pronto para
 * uso neste ambiente.
 */
export function escolherProvedor(env: NodeJS.ProcessEnv = process.env): ProvedorConsultaCredito | null {
  const nome = String(env.CREDIT_CHECK_PROVIDER ?? "").trim().toLowerCase();

  if (nome === "simulado") {
    return ehProducao(env) ? null : provedorSimulado;
  }

  // Aqui entra o fornecedor real quando o Cadu contratar (issue #154).
  return null;
}

/** Quantas horas uma consulta "vale" antes de deixar consultar de novo. */
export const HORAS_ENTRE_CONSULTAS = 24;

/** Há uma consulta do mesmo documento dentro do prazo? Evita pagar duas vezes no mesmo dia. */
export function consultaRecente(
  ultimaConsultaEm: string | Date | null | undefined,
  agora: Date = new Date()
): boolean {
  if (!ultimaConsultaEm) return false;
  const quando = new Date(ultimaConsultaEm).getTime();
  if (Number.isNaN(quando)) return false;
  return agora.getTime() - quando < HORAS_ENTRE_CONSULTAS * 60 * 60 * 1000;
}

/** De onde vem o documento do inquilino: CNPJ fica em `document`; CPF em `cpf` (ou `document`, nos antigos). */
export function documentoDoInquilino(inquilino: {
  document_type?: string | null;
  document?: string | null;
  cpf?: string | null;
}): { tipo: TipoDocumento; documento: string } {
  const tipo: TipoDocumento = inquilino.document_type === "cnpj" ? "cnpj" : "cpf";
  const documento = tipo === "cnpj" ? inquilino.document : inquilino.cpf || inquilino.document;
  return { tipo, documento: somenteDigitos(documento) };
}
