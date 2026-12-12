import { addMonths, differenceInMonths, parseISO } from "date-fns";

/**
 * Multa da "Cláusula 12 Meses" da rescisão (issue #182).
 *
 * Regra: (3 aluguéis ÷ 12) × meses que faltam para completar 12 meses de contrato.
 * - Isento SÓ quem completou 12 meses: saída no mesmo dia do início, um ano
 *   depois, ou mais tarde (início 10/01/2026 → isento a partir de 10/01/2027).
 * - Meses que faltam = meses inteiros entre a saída e o aniversário de 12 meses
 *   (mesma conta da cláusula proporcional). Ex.: início 01/06/2026, saída
 *   03/09/2026 → faltam 8 meses e 29 dias → 8 meses.
 * - Enquanto não completou 12 meses, cobra no mínimo 1 mês: antes, todo o
 *   12º mês aparecia como "Isento" e a multa saía zerada (LEMOS APTO 04,
 *   início 10/01/2026, saída 10/12/2026).
 *
 * Datas no formato "yyyy-MM-dd".
 */
export function calcularMulta12Meses(params: {
  inicio: string;
  saida: string;
  aluguel: number;
}): { isento: boolean; meses: number; valor: number } {
  const inicio = parseISO(params.inicio);
  const saida = parseISO(params.saida);
  const aniversario = addMonths(inicio, 12);

  if (saida >= aniversario) return { isento: true, meses: 0, valor: 0 };

  const meses = Math.min(12, Math.max(1, differenceInMonths(aniversario, saida)));
  const valor = Math.round(((3 * (params.aluguel || 0)) / 12) * meses * 100) / 100;
  return { isento: false, meses, valor };
}
