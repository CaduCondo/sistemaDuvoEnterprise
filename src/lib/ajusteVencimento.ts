import { diasEntre } from "./contractEnd";
import { calcularProporcionalAluguelEGaragem } from "./rentalCalculations";

// Issue #146: ao mudar o DIA de vencimento da locação para mais tarde (ex.: 15 -> 30), o inquilino
// ganha os dias entre a data antiga e a nova. Esses dias são cobrados (aluguel/30 x dias, garagem
// separada) UMA vez, no primeiro recebimento em aberto. Mover para mais cedo só troca a data.
// Regra de conta num lugar só, para a tela e os testes não divergirem.

export interface AjusteDeVencimento {
  /** Nova data de vencimento do recebimento (mesmo mês, dia novo ou último dia do mês). */
  novaData: string;
  /** Dias a cobrar (0 quando o novo vencimento não é mais tarde). */
  dias: number;
  aluguel: number;
  garagem: number;
  total: number;
  descricaoAluguel: string;
  descricaoGaragem: string;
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

  const dias = Math.max(0, diasEntre(vencimentoAntigo, novaData));
  const prop = calcularProporcionalAluguelEGaragem(aluguel, garagem, dias);
  const rotulo = `Ajuste do novo vencimento (${dias} dias, de ${ddmm(vencimentoAntigo)} para ${ddmm(novaData)})`;

  return {
    novaData,
    dias,
    aluguel: prop.aluguel,
    garagem: prop.garagem,
    total: prop.total,
    descricaoAluguel: `Aluguel - ${rotulo}`,
    descricaoGaragem: `Garagem - ${rotulo}`,
  };
}
