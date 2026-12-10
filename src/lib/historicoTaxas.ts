/**
 * Histórico anual de pagamento das Taxas Adm e Ger (issue #156).
 *
 * Aqui mora a regra de "quanto de taxa o sistema calcula" -- a MESMA usada
 * pelos cards "Taxa Adm" e "Taxa Ger" da página Financeiro (uma regra só,
 * para o card e o histórico nunca discordarem):
 *
 *   - entram só os recebimentos pagos, parciais ou renegociados (#119);
 *   - o Recebimento de Rescisão fica de fora (é caução, não receita -- #49),
 *     exceto, na Rescisão única (#175), o aluguel/vaga proporcional e a multa;
 *   - valores negativos ficam de fora;
 *   - taxa = valor pago x percentual da configuração (padrão 5% e 3%);
 *   - a partir do início do VALOR FECHADO (#172, jan/2027): taxa = valor
 *     fechado do mês, sem olhar o recebido nem as isenções;
 *   - local isento de uma taxa não paga aquela taxa (as isenções são
 *     separadas: um local pode ser isento só da Adm, só da Ger, ou das duas).
 *
 * O "valor pago" de cada mês (o que foi de fato retirado de taxa) é digitado
 * pelo Cadu e guardado na tabela fee_payment_history. A diferença entre os
 * dois é "viva": muda quando entram pagamentos atrasados ou correções.
 */

import { baseDasTaxasDaRescisao } from "@/lib/rescisaoUnica";

export type TipoTaxa = "admin" | "management";

export const MESES_DO_ANO = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
] as const;

/**
 * Valor fechado mensal (#172): a partir de jan/2027 a Taxa Adm passa a ser
 * R$ 10.000,00 e a Ger R$ 4.000,00 por mês, sem olhar o que foi recebido nem
 * as isenções por local. Meses de referência ANTES do início continuam com
 * a porcentagem -- assim os números de 2026 não mudam.
 */
export interface ValorFechado {
  adm: number;
  ger: number;
  inicioAno: number;
  inicioMes: number;
}

export interface RegrasDasTaxas {
  percentualAdm: number;
  percentualGer: number;
  locaisIsentosAdm: string[];
  locaisIsentosGer: string[];
  valorFechado?: ValorFechado | null;
}

/** Monta as regras a partir da linha da tabela configs (uma leitura só para todas as telas). */
export function regrasDaConfig(config: any, locaisIsentosAdm: string[], locaisIsentosGer: string[]): RegrasDasTaxas {
  let valorFechado: ValorFechado | null = null;
  // Valor fechado vale quando algum dos dois valores está preenchido (> 0);
  // não depende mais de um botão ligar/desligar (Cadu, 10/dez/2026).
  const adm = Number(config?.admin_fee_fixed_amount) || 0;
  const ger = Number(config?.management_fee_fixed_amount) || 0;
  if (adm > 0 || ger > 0) {
    const [ano, mes] = String(config.fixed_fee_start || "2027-01-01").split("-").map(Number);
    valorFechado = {
      adm,
      ger,
      inicioAno: ano || 2027,
      inicioMes: mes || 1,
    };
  }
  return {
    percentualAdm: config?.admin_fee_percentage != null ? Number(config.admin_fee_percentage) : 5,
    percentualGer: config?.management_fee_percentage != null ? Number(config.management_fee_percentage) : 3,
    locaisIsentosAdm,
    locaisIsentosGer,
    valorFechado,
  };
}

/** O mês de referência (ano/mês) já está no período de valor fechado? */
export function usaValorFechado(regras: RegrasDasTaxas, ano: number, mes: number): boolean {
  const f = regras.valorFechado;
  if (!f) return false;
  return ano * 12 + mes >= f.inicioAno * 12 + f.inicioMes;
}

/** Uma linha de recebimento, do jeito que a tabela de Recebimentos mostra. */
export interface LinhaParaTaxa {
  paidAmount: number;
  status: string;
  paymentKind?: string | null;
  locationId?: string | null;
  mes?: number;
}

const STATUS_QUE_CONTAM = ["paid", "partial", "renegotiated"];

/**
 * Tipo da linha que representa, nas contas das taxas e na aba Locações, a
 * parte de uma Rescisão única (#175) que é receita: aluguel/vaga proporcional
 * + multa. Diferente de 'termination', que continua de fora.
 */
export const PARTE_DA_RESCISAO_NAS_TAXAS = "rescisao_aluguel";

export function arredondarCentavos(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

/** Soma as duas taxas de um conjunto de linhas (regra dos cards). */
export function calcularTaxas(linhas: LinhaParaTaxa[], regras: RegrasDasTaxas): { taxaAdm: number; taxaGer: number } {
  const taxaAdm = regras.percentualAdm / 100;
  const taxaGer = regras.percentualGer / 100;
  let adm = 0;
  let ger = 0;
  for (const l of linhas) {
    if (l.paymentKind === "termination") continue;
    if (!STATUS_QUE_CONTAM.includes(l.status)) continue;
    const pago = Number(l.paidAmount) || 0;
    // A parte da Rescisão única que entra nas taxas (#175) pode ser negativa:
    // crédito de um mês já pago quando a saída foi antes do vencimento.
    if (l.paymentKind === PARTE_DA_RESCISAO_NAS_TAXAS ? pago === 0 : pago <= 0) continue;
    const local = l.locationId ?? "";
    if (!regras.locaisIsentosAdm.includes(local)) adm += pago * taxaAdm;
    if (!regras.locaisIsentosGer.includes(local)) ger += pago * taxaGer;
  }
  return { taxaAdm: adm, taxaGer: ger };
}

/**
 * Taxas de um período (um ano, vários meses), do jeito que o Financeiro filtra:
 * mês no valor fechado soma o valor fechado (mesmo sem recebimento); mês antes
 * do início soma a porcentagem das linhas daquele mês.
 */
export function calcularTaxasDoPeriodo(
  linhas: LinhaParaTaxa[],
  regras: RegrasDasTaxas,
  ano: number,
  meses: number[]
): { taxaAdm: number; taxaGer: number } {
  let adm = 0;
  let ger = 0;
  for (const mes of Array.from(new Set(meses))) {
    if (usaValorFechado(regras, ano, mes)) {
      adm += regras.valorFechado!.adm;
      ger += regras.valorFechado!.ger;
    } else {
      const t = calcularTaxas(linhas.filter((l) => Number(l.mes) === mes), regras);
      adm += t.taxaAdm;
      ger += t.taxaGer;
    }
  }
  return { taxaAdm: adm, taxaGer: ger };
}

/**
 * Transforma um recebimento do banco nas linhas que a tabela de Recebimentos
 * mostra (ver formattedPayments em src/pages/financial.tsx): um boleto pago
 * em várias vezes vira uma linha "paga" por pagamento feito; sem histórico,
 * vale o paid_amount e o status do próprio boleto.
 */
export function linhasDoRecebimentoParaTaxa(recebimento: any): LinhaParaTaxa[] {
  const base = {
    paymentKind: recebimento.payment_kind ?? null,
    locationId: recebimento.rentals?.properties?.location_id ?? null,
    mes: Number(recebimento.reference_month),
  };
  // Rescisão única (#175): entra só aluguel/vaga proporcional + multa, e só
  // quando ela estiver totalmente paga. Caução, despesas e desconto nunca.
  const daRescisao = baseDasTaxasDaRescisao(recebimento);
  if (daRescisao !== null) {
    const paga = recebimento.status === "paid";
    return [{ ...base, paymentKind: PARTE_DA_RESCISAO_NAS_TAXAS, paidAmount: paga ? daRescisao : 0, status: paga ? "paid" : "pending" }];
  }
  const historico = Array.isArray(recebimento.partial_payments) ? recebimento.partial_payments : [];
  if (historico.length === 0) {
    return [{ paidAmount: Number(recebimento.paid_amount) || 0, status: recebimento.status, ...base }];
  }
  return historico.map((entrada: any) => ({ paidAmount: Number(entrada?.amount) || 0, status: "paid", ...base }));
}

/** Taxa Adm e Ger que o sistema calcula hoje, mês a mês (índice 0 = Janeiro). */
export function taxasDoSistemaPorMes(recebimentos: any[], regras: RegrasDasTaxas, ano?: number): { adm: number[]; ger: number[] } {
  const porMes: LinhaParaTaxa[][] = Array.from({ length: 12 }, () => []);
  for (const r of recebimentos) {
    for (const linha of linhasDoRecebimentoParaTaxa(r)) {
      if (linha.mes && linha.mes >= 1 && linha.mes <= 12) porMes[linha.mes - 1].push(linha);
    }
  }
  const adm: number[] = [];
  const ger: number[] = [];
  for (let i = 0; i < 12; i++) {
    const linhas = porMes[i];
    const t = ano !== undefined && usaValorFechado(regras, ano, i + 1)
      ? { taxaAdm: regras.valorFechado!.adm, taxaGer: regras.valorFechado!.ger }
      : calcularTaxas(linhas, regras);
    adm.push(arredondarCentavos(t.taxaAdm));
    ger.push(arredondarCentavos(t.taxaGer));
  }
  return { adm, ger };
}

export function totalDoAno(valores: Array<number | null | undefined>): number {
  return arredondarCentavos(valores.reduce<number>((soma, v) => soma + (Number(v) || 0), 0));
}

/** Diferença = sistema hoje - valor pago. Sem valor pago registrado, não há diferença. */
export function diferencaParaOSistema(pago: number | null | undefined, sistemaHoje: number): number | null {
  if (pago === null || pago === undefined) return null;
  return arredondarCentavos(sistemaHoje - pago);
}
