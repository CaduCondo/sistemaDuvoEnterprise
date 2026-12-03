import { diasEntre } from "./contractEnd";
import { calcularProporcionalAluguelEGaragem } from "./rentalCalculations";

// Issue #146 (regra do Cadu, 30/nov a 3/dez/2026): ao mudar o DIA de vencimento da locação, os dias
// entre o vencimento antigo e o novo, no mês do recebimento escolhido, viram:
//   - COBRANÇA (aluguel/30 x dias, garagem em linha separada) quando o novo dia é mais TARDE
//     (o inquilino ganhou esses dias);
//   - DESCONTO dos mesmos dias quando o novo dia é mais CEDO (esses dias já estavam pagos: ele
//     passa a pagar de novo antes de a data antiga chegar).
// Regra de conta num lugar só, para a tela e os testes não divergirem.

export interface LinhaDeAjuste {
  description: string;
  /** Positivo na cobrança, NEGATIVO no desconto (o total do recebimento soma as linhas). */
  amount: number;
  type: "addition" | "deduction";
}

export interface AjusteDeVencimento {
  /** Nova data de vencimento do recebimento (mesmo mês, dia novo ou último dia do mês). */
  novaData: string;
  tipo: "cobranca" | "desconto" | "nenhum";
  /** Quantidade de dias (sempre positiva). */
  dias: number;
  /** Linhas prontas para o bloco Formação de Valores (vazio quando não há ajuste). */
  linhas: LinhaDeAjuste[];
  /** Soma das linhas: positivo cobra, negativo desconta. */
  total: number;
}

function ddmm(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

export function calcularAjusteDeVencimento(args: {
  vencimentoAntigo: string; // YYYY-MM-DD
  novoDia: number;
  aluguel: number;
  garagem: number;
}): AjusteDeVencimento {
  const { vencimentoAntigo, novoDia, aluguel, garagem } = args;
  const [ano, mes] = vencimentoAntigo.split("-").map(Number);
  const diasNoMes = new Date(ano, mes, 0).getDate();
  const dia = Math.min(novoDia, diasNoMes);
  const novaData = `${String(ano).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;

  const diferenca = diasEntre(vencimentoAntigo, novaData);
  if (diferenca === 0) return { novaData, tipo: "nenhum", dias: 0, linhas: [], total: 0 };

  const dias = Math.abs(diferenca);
  const prop = calcularProporcionalAluguelEGaragem(aluguel, garagem, dias);
  const textoDias = `${dias} ${dias === 1 ? "dia" : "dias"}`;
  const motivo = `vencimento mudou de ${ddmm(vencimentoAntigo)} para ${ddmm(novaData)}`;
  const cobranca = diferenca > 0;
  const sinal = cobranca ? 1 : -1;
  const tipoLinha = cobranca ? "addition" : "deduction";

  const linhas: LinhaDeAjuste[] = [
    {
      description: cobranca
        ? `Aluguel - ${textoDias} a mais (${motivo})`
        : `Desconto do aluguel - ${textoDias} já pagos (${motivo})`,
      amount: sinal * prop.aluguel,
      type: tipoLinha,
    },
  ];
  if (prop.garagem > 0) {
    linhas.push({
      description: cobranca
        ? `Garagem - ${textoDias} a mais (${motivo})`
        : `Desconto da garagem - ${textoDias} já pagos (${motivo})`,
      amount: sinal * prop.garagem,
      type: tipoLinha,
    });
  }

  return { novaData, tipo: cobranca ? "cobranca" : "desconto", dias, linhas, total: sinal * prop.total };
}

/**
 * Escolhe o recebimento que recebe o ajuste: o recebimento REGULAR em aberto (pendente/atrasado)
 * do MÊS ATUAL; se o do mês atual já foi pago (ou parcial, ou não existe), o primeiro em aberto
 * dos meses seguintes. Recebimentos de meses PASSADOS ainda em aberto nunca levam o ajuste
 * (ex.: 3 meses atrasados, ou fev a dez/2025 nunca baixados).
 * O mês é o do vencimento ANTIGO do recebimento. `hojeISO` = YYYY-MM-DD de hoje (horário do Brasil).
 */
export function escolherRecebimentoDoAjuste<T extends { due_date: string; contract_end?: boolean | null; payment_kind?: string | null }>(
  pagamentosEmAberto: T[],
  hojeISO: string
): T | undefined {
  const mesDeHoje = hojeISO.slice(0, 7);
  return pagamentosEmAberto
    .filter((p) => !p.contract_end && p.payment_kind !== "agreement" && p.payment_kind !== "termination")
    .filter((p) => String(p.due_date).slice(0, 7) >= mesDeHoje)
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))[0];
}
