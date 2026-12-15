/**
 * Regras do CAMPO DE VALOR (R$) digitável — um lugar só para todas as telas.
 *
 * Por que existe (10/dez/2026, pedido do Cadu): cada tela tinha a sua máscara
 * de dinheiro e quase todas jogavam fora o "-" ao digitar. Resultado: em
 * campos onde o valor PODE ser negativo (ex.: Valor a Pagar da rescisão quando
 * a imobiliária devolve dinheiro, Valor Devolvido do caução) não dava para
 * digitar o sinal, ou o valor aparecia sem sinal e sem a cor vermelha.
 *
 * Padrão decidido com o Cadu:
 * - Só alguns campos aceitam negativo (ver docs/REGRAS_DE_NEGOCIO.md,
 *   "Campos de valor negativos"). Nos demais (aluguel, caução, parcelas,
 *   comissões, renda, taxas) o "-" continua sendo ignorado.
 * - Para deixar negativo, basta digitar "-" em qualquer posição do campo;
 *   apagar o "-" volta a ser positivo.
 * - Valor negativo aparece SEMPRE com o "-" colado no R$ ("-R$ 1.234,56",
 *   padrão de 28/ago/2026) e em vermelho.
 */

const formatarAbsoluto = (valor: number): string =>
  Math.abs(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Máscara usada ENQUANTO a pessoa digita. Os dígitos são lidos como centavos
 * (digitar 12345 vira R$ 123,45), igual às máscaras antigas.
 */
export function mascaraValor(texto: string, permiteNegativo: boolean): string {
  if (!texto) return "";
  const negativo = permiteNegativo && texto.includes("-");
  const digitos = texto.replace(/\D/g, "");
  // Só o "-" digitado (campo ainda sem número): mantém o sinal para a
  // pessoa continuar digitando.
  if (!digitos) return negativo ? "-" : "";
  const valor = parseInt(digitos, 10) / 100;
  // O sinal fica guardado mesmo quando o valor ainda é zero ("-R$ 0,00"):
  // quem digita "-" num campo com R$ 0,00 não pode perder o sinal.
  return `${negativo ? "-" : ""}R$ ${formatarAbsoluto(valor)}`;
}

/** Número do campo (com sinal) para conta e para gravar. Vazio vira 0. */
export function valorDoCampo(texto: string | null | undefined): number {
  if (!texto) return 0;
  const negativo = texto.includes("-");
  const limpo = texto.replace(/[^\d,]/g, "").replace(",", ".");
  const valor = parseFloat(limpo);
  if (isNaN(valor) || valor === 0) return 0;
  return negativo ? -valor : valor;
}

/** Texto inicial do campo a partir de um número já gravado/calculado. */
export function valorParaCampo(valor: number | null | undefined, permiteNegativo: boolean): string {
  const n = Number(valor) || 0;
  const negativo = permiteNegativo && n < 0;
  return `${negativo ? "-" : ""}R$ ${formatarAbsoluto(n)}`;
}

/** Classe de cor do padrão: vermelho só quando o valor é negativo. */
export function corDoValor(valor: number | null | undefined): string {
  return (Number(valor) || 0) < 0 ? "text-red-600" : "";
}
