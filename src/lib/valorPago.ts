/**
 * Valor pago com o sinal certo para MOSTRAR na tela.
 *
 * Por que existe (09/dez/2026, caso JD. COLOMBO APTO 08 em produção):
 * quando a imobiliária DEVOLVE dinheiro ao inquilino (Recebimento de Rescisão
 * com caução maior que o que ele deve), o "valor esperado" fica negativo
 * (ex.: -R$ 5.121,36), mas o valor pago é gravado sem sinal (R$ 5.121,36),
 * porque é o valor que saiu de fato. A lista de Recebimentos Pagos lia só o
 * valor pago e mostrava a devolução em VERDE e positiva, como se fosse
 * dinheiro recebido.
 *
 * Regra: se o esperado é negativo, o pago é uma devolução -> negativo.
 * Só para exibir; não muda nada gravado no banco.
 */
export function valorPagoComSinal(paidAmount: number | null | undefined, expectedAmount: number | null | undefined): number {
  const pago = Number(paidAmount) || 0;
  const esperado = Number(expectedAmount) || 0;
  return esperado < 0 ? -Math.abs(pago) : pago;
}
