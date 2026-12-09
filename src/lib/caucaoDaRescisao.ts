/**
 * Qual caução a tela do Recebimento de Rescisão deve mostrar (issue #167).
 *
 * Numa RESCISÃO o valor da devolução é decidido no dia em que ela é feita e
 * fica gravado em `payments.termination_corrected_deposit` (o corretor pode
 * ter devolvido um valor combinado). Recalcular a poupança depois, com os
 * índices de hoje, muda o número sozinho (LEMOS APTO 05: gravado R$ 3.059,46,
 * tela mostrava R$ 3.227,36). Então vale o GRAVADO.
 *
 * O Fim de Contrato em aberto é diferente: ele nasce junto com a locação, com
 * caução 0, e é corrigido na hora até a data fim (mesma regra das listas,
 * `atualizarFimDeContrato`). Aí vale o RECALCULADO.
 *
 * Devolve o valor sem sinal (a tela põe o "-" na frente).
 */
export function caucaoParaMostrar(params: {
  contratoFim: boolean;
  gravado: number | null | undefined;
  recalculado: number | null | undefined;
}): number {
  const { contratoFim, gravado, recalculado } = params;
  const temGravado = gravado !== null && gravado !== undefined && !Number.isNaN(Number(gravado));
  const temRecalculado = recalculado !== null && recalculado !== undefined && Number(recalculado) > 0;

  if (!contratoFim && temGravado) return Math.abs(Number(gravado));
  if (temRecalculado) return Number(recalculado);
  return temGravado ? Math.abs(Number(gravado)) : 0;
}
