/**
 * ============================================================================
 * RESCISÃO EM UM RECEBIMENTO SÓ (issue #175, regra do Cadu de 09/dez/2026)
 * ============================================================================
 *
 * Até aqui (#49, ago/2026) a rescisão gerava DOIS recebimentos: um de aluguel
 * (proporcional + vaga + multa) e o Recebimento de Rescisão (caução + despesas
 * + desconto). Agora é UM só, com os seis campos, nesta ordem:
 *
 *   Caução Corrigido p/ Devolução       (negativo)   NÃO entra nas taxas
 *   Despesas Adicionais                 (positivo)   NÃO entra nas taxas
 *   Aluguel - Valor Proporcional                     entra nas taxas
 *   Vaga Garagem - Valor Proporcional                entra nas taxas
 *   Multa Rescisória                                 entra nas taxas
 *   Valor de Desconto                   (negativo)   NÃO entra nas taxas
 *
 * As três partes que entram nas taxas ficam gravadas em colunas próprias
 * (termination_proportional_rent / _garage / termination_penalty). É por elas
 * -- nunca pelo texto das linhas -- que o Financeiro sabe quanto da Rescisão
 * é receita. Uma Rescisão antiga (2 recebimentos) tem essas colunas vazias.
 *
 * Toda a regra de dinheiro da rescisão nova mora AQUI; o terminationService,
 * a tela e o Financeiro só chamam.
 */
import { calcularProporcionalAluguelEGaragem } from "@/lib/rentalCalculations";

export type SituacaoDaSaida = "antes" | "no_dia" | "depois";

export interface DiasDoProporcional {
  situacao: SituacaoDaSaida;
  /** Dias cobrados no proporcional (mês de 30 dias). */
  dias: number;
  /** Primeiro dia cobrado (dia seguinte ao último vencimento), AAAA-MM-DD. */
  inicio: string;
  /** Último dia cobrado = dia da saída, AAAA-MM-DD. */
  fim: string;
}

function ultimoDiaDoMes(ano: number, mes: number): number {
  return new Date(ano, mes, 0).getDate();
}

function iso(ano: number, mes: number, dia: number): string {
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** Dia seguinte ao vencimento do mês (ano, mes), já ajustado para meses curtos. */
function diaSeguinteAoVencimento(ano: number, mes: number, diaVencimento: number): string {
  const venc = Math.min(diaVencimento, ultimoDiaDoMes(ano, mes));
  const d = new Date(ano, mes - 1, venc + 1);
  return iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/**
 * Quantos dias de aluguel a rescisão cobra.
 *
 * O aluguel que vence no dia X paga o período que TERMINA no dia X (do dia
 * seguinte ao vencimento anterior até X). Mês sempre de 30 dias. O dia da
 * saída conta. Exemplo do Cadu (vencimento 15):
 *   - saída 10/11 (antes): 30 − (15 − 10) = 25 dias (16/10 a 10/11);
 *   - saída 15/11 (no dia): 0 dias -- o recebimento do mês cobre até o dia 15;
 *   - saída 27/11 (depois): 27 − 15 = 12 dias (16/11 a 27/11).
 *
 * ⚠️ 09/dez/2026: a contagem antiga usava dias de calendário + 1 (10/11 dava
 * 27 dias). A forma de contar ainda está em confirmação com o Cadu (issue
 * #175): se mudar, muda SÓ aqui.
 */
export function diasDoProporcional(dataSaida: string, diaVencimento: number): DiasDoProporcional {
  const [ano, mes, dia] = dataSaida.split("-").map(Number);
  const vencNoMes = Math.min(diaVencimento, ultimoDiaDoMes(ano, mes));

  if (dia === vencNoMes) {
    return { situacao: "no_dia", dias: 0, inicio: dataSaida, fim: dataSaida };
  }
  if (dia > vencNoMes) {
    return {
      situacao: "depois",
      dias: Math.min(30, dia - vencNoMes),
      inicio: diaSeguinteAoVencimento(ano, mes, diaVencimento),
      fim: dataSaida,
    };
  }
  const mesAnterior = mes === 1 ? 12 : mes - 1;
  const anoAnterior = mes === 1 ? ano - 1 : ano;
  return {
    situacao: "antes",
    dias: Math.max(0, 30 - (vencNoMes - dia)),
    inicio: diaSeguinteAoVencimento(anoAnterior, mesAnterior, diaVencimento),
    fim: dataSaida,
  };
}

/** O que fazer com o recebimento REGULAR de aluguel do mês da saída. */
export type AcaoNoRecebimentoDoMes =
  | "apagar" // antes do vencimento e ainda não pago: o aluguel não vai mais até o vencimento
  | "manter" // no dia ou depois do vencimento: ele cobra até o vencimento
  | "manter_com_credito" // antes do vencimento mas já pago/parcial: não se apaga dinheiro recebido
  | "criar_mes_cheio" // no dia/depois e o mês não existe (dado antigo): cria o mês cheio
  | "nada"; // antes do vencimento e o mês não existe: só a Rescisão

export function acaoNoRecebimentoDoMes(
  situacao: SituacaoDaSaida,
  statusDoMes: string | null | undefined
): AcaoNoRecebimentoDoMes {
  const existe = !!statusDoMes;
  if (situacao === "antes") {
    if (!existe) return "nada";
    return statusDoMes === "pending" ? "apagar" : "manter_com_credito";
  }
  return existe ? "manter" : "criar_mes_cheio";
}

export interface LinhaDaRescisao {
  description: string;
  amount: number;
  type: "addition" | "deduction";
  nota?: string;
}

export interface EntradaDaRescisao {
  /** Caução corrigido (positivo); grava-se negativo. */
  caucaoCorrigido: number;
  despesasAdicionais: number;
  aluguelMensal: number;
  garagemMensal: number;
  diaVencimento: number;
  dataSaida: string;
  multa: number;
  /** Desconto (positivo); grava-se negativo. */
  desconto: number;
  /** Ação já decidida para o recebimento do mês (ver acaoNoRecebimentoDoMes). */
  acao: AcaoNoRecebimentoDoMes;
}

export interface RescisaoMontada {
  dias: DiasDoProporcional;
  caucao: number;
  despesas: number;
  aluguelProporcional: number;
  garagemProporcional: number;
  multa: number;
  desconto: number;
  /** Aluguel + vaga proporcional + multa: a parte que entra nas taxas. */
  baseDasTaxas: number;
  total: number;
  breakdown: LinhaDaRescisao[];
}

const centavos = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const dataBR = (d: string) => d.split("-").reverse().join("/");

/** Monta o Recebimento de Rescisão único: valores, linhas e base das taxas. */
export function montarRescisao(e: EntradaDaRescisao): RescisaoMontada {
  const dias = diasDoProporcional(e.dataSaida, e.diaVencimento);
  const prop = calcularProporcionalAluguelEGaragem(e.aluguelMensal, e.garagemMensal, dias.dias);

  let aluguel = prop.aluguel;
  let garagem = prop.garagem;
  let nota = dias.dias > 0
    ? `* Proporcional de ${dias.dias} ${dias.dias === 1 ? "dia" : "dias"} - de ${dataBR(dias.inicio)} até ${dataBR(dias.fim)}`
    : undefined;

  if (e.acao === "manter_com_credito") {
    // O mês (cheio) já foi pago ou começou a ser pago: a Rescisão devolve a
    // diferença entre o cheio e o proporcional, como crédito (negativo).
    aluguel = centavos(prop.aluguel - e.aluguelMensal);
    garagem = centavos(prop.garagem - e.garagemMensal);
    nota = `* Crédito: proporcional de ${dias.dias} dias (${dataBR(dias.inicio)} até ${dataBR(dias.fim)}) menos o aluguel do mês já pago`;
  }

  const caucao = e.caucaoCorrigido > 0 ? -centavos(e.caucaoCorrigido) : 0;
  const despesas = centavos(Math.abs(e.despesasAdicionais || 0));
  const multa = centavos(Math.max(0, e.multa || 0));
  const desconto = e.desconto ? -centavos(Math.abs(e.desconto)) : 0;
  const baseDasTaxas = centavos(aluguel + garagem + multa);
  const total = centavos(caucao + despesas + baseDasTaxas + desconto);

  const breakdown: LinhaDaRescisao[] = [
    { description: "Caução Corrigido p/ Devolução", amount: caucao, type: "deduction" },
  ];
  if (despesas !== 0) breakdown.push({ description: "Despesas Adicionais", amount: despesas, type: "addition" });
  if (aluguel !== 0) breakdown.push({ description: "Aluguel - Valor Proporcional *", amount: aluguel, type: "addition", ...(nota ? { nota } : {}) });
  if (garagem !== 0) breakdown.push({ description: "Vaga Garagem - Valor Proporcional *", amount: garagem, type: "addition", ...(nota ? { nota } : {}) });
  if (multa !== 0) breakdown.push({ description: "Multa Rescisória", amount: multa, type: "addition" });
  if (desconto !== 0) breakdown.push({ description: "Valor Desconto", amount: desconto, type: "deduction" });

  return { dias, caucao, despesas, aluguelProporcional: aluguel, garagemProporcional: garagem, multa, desconto, baseDasTaxas, total, breakdown };
}

/**
 * Quanto de um recebimento de Rescisão entra na base das taxas Adm/Ger.
 * Devolve null quando o recebimento não é uma Rescisão única (aluguel comum,
 * ou Rescisão antiga, de antes da #175, cujas colunas estão vazias).
 */
export function baseDasTaxasDaRescisao(recebimento: {
  payment_kind?: string | null;
  termination_proportional_rent?: number | string | null;
  termination_proportional_garage?: number | string | null;
  termination_penalty?: number | string | null;
}): number | null {
  if (recebimento.payment_kind !== "termination") return null;
  const partes = [
    recebimento.termination_proportional_rent,
    recebimento.termination_proportional_garage,
    recebimento.termination_penalty,
  ];
  if (partes.every((p) => p === null || p === undefined)) return null;
  return centavos(partes.reduce<number>((s, p) => s + (Number(p) || 0), 0));
}

/**
 * Total da Rescisão única a partir das colunas gravadas (a tela recalcula o
 * total quando o corretor muda despesas ou desconto).
 */
export function totalDaRescisao(p: {
  caucao: number;
  despesas: number;
  baseDasTaxas: number;
  desconto: number;
}): number {
  return centavos((Number(p.caucao) || 0) + (Number(p.despesas) || 0) + (Number(p.baseDasTaxas) || 0) + (Number(p.desconto) || 0));
}

/**
 * Para as contas de receita (Painel, gráficos): um recebimento como ele deve
 * ser somado. Aluguel comum volta igual; Rescisão única vira só a parte que é
 * receita (aluguel/vaga proporcional + multa), contada como recebida só quando
 * a Rescisão está toda paga; Rescisão antiga volta null (fica de fora, #49/#120).
 */
export function comoReceita<T extends Record<string, any>>(p: T): T | null {
  if (p.payment_kind !== "termination") return p;
  const base = baseDasTaxasDaRescisao(p);
  if (base === null) return null;
  const paga = p.status === "paid";
  return { ...p, expected_amount: base, paid_amount: paga ? base : 0, status: paga ? "paid" : "pending" };
}
